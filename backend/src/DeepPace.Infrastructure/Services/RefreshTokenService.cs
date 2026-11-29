using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using DeepPace.Application.Common;
using DeepPace.Application.Interfaces;
using DeepPace.Domain.Entities;
using DeepPace.Domain.Enums;

public class RefreshTokenService : IRefreshTokenService
{
    private readonly IDeepPaceDbContext _dbContext;

    public RefreshTokenService(IDeepPaceDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public static string HashToken(string rawToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    private static string GenerateRawToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(32);
        return Convert.ToBase64String(bytes).Replace("+", "-").Replace("/", "_").TrimEnd('=');
    }

    private static (string RawToken, RefreshToken TokenEntity) CreateTokenPair(
        Guid userId,
        Guid? familyId,
        bool isPersistent,
        int authenticationVersion,
        DateTimeOffset now)
    {
        var rawToken = GenerateRawToken();
        var tokenHash = HashToken(rawToken);

        var token = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            FamilyId = familyId ?? Guid.NewGuid(),
            TokenHash = tokenHash,
            ExpiresAt = now.AddDays(30),
            IsPersistent = isPersistent,
            AuthenticationVersion = authenticationVersion,
            CreatedAt = now
        };

        return (rawToken, token);
    }

    public async Task<(string RawToken, RefreshToken TokenEntity)> IssueTokenAsync(
        Guid userId,
        Guid? familyId = null,
        bool isPersistent = true,
        int? authenticationVersion = null,
        CancellationToken ct = default)
    {
        int authVersion;
        if (authenticationVersion.HasValue)
        {
            authVersion = authenticationVersion.Value;
        }
        else
        {
            var user = await _dbContext.Users.AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == userId, ct);
            authVersion = user?.AuthenticationVersion ?? 1;
        }

        var (rawToken, token) = CreateTokenPair(userId, familyId, isPersistent, authVersion, DateTimeOffset.UtcNow);
        await _dbContext.RefreshTokens.AddAsync(token, ct);
        await _dbContext.SaveChangesAsync(ct);

        return (rawToken, token);
    }

    public async Task<Result<(string NewRawToken, RefreshToken NewToken, User User)>> RotateTokenAsync(
        string rawRefreshToken,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            return Error.Custom("AUTH_INVALID_CREDENTIALS", "Refresh token is required.");
        }

        var hash = HashToken(rawRefreshToken);
        var now = DateTimeOffset.UtcNow;

        var token = await _dbContext.RefreshTokens
            .Include(r => r.User)
            .ThenInclude(u => u!.Role)
            .FirstOrDefaultAsync(r => r.TokenHash == hash, ct);

        if (token == null || token.User == null || token.User.IsDeleted)
        {
            return Error.Custom("AUTH_INVALID_CREDENTIALS", "Invalid refresh token.");
        }

        var stateResult = await EvaluateTokenStateAsync(token, rawRefreshToken, now, ct);
        if (stateResult != null)
        {
            return stateResult;
        }

        // Active unused token: insert successor and atomically claim predecessor within a single transaction commit.
        var expectedAuthVersion = token.User.AuthenticationVersion;
        var (newRawToken, newToken) = CreateTokenPair(
            token.UserId,
            token.FamilyId,
            token.IsPersistent,
            expectedAuthVersion,
            now);

        if (_dbContext is DbContext efContext)
        {
            var ownsTransaction = efContext.Database.CurrentTransaction == null;
            await using var transaction = ownsTransaction
                ? await efContext.Database.BeginTransactionAsync(ct)
                : null;

            await _dbContext.RefreshTokens.AddAsync(newToken, ct);
            await _dbContext.SaveChangesAsync(ct);

            var claimedRows = await _dbContext.RefreshTokens
                .Where(r => r.Id == token.Id
                    && r.UsedAt == null
                    && r.RevokedAt == null
                    && r.AuthenticationVersion == token.AuthenticationVersion)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(r => r.UsedAt, now)
                    .SetProperty(r => r.ReplacedByTokenId, newToken.Id)
                    .SetProperty(r => r.UpdatedAt, now), ct);

            if (claimedRows == 0)
            {
                if (transaction != null)
                {
                    await transaction.RollbackAsync(ct);
                }
                efContext.Entry(newToken).State = EntityState.Detached;
                await efContext.Entry(token).ReloadAsync(ct);
                await efContext.Entry(token.User).ReloadAsync(ct);

                var retryEvaluation = await EvaluateTokenStateAsync(token, rawRefreshToken, now, ct);
                if (retryEvaluation != null)
                {
                    return retryEvaluation;
                }

                return Error.Custom("AUTH_INVALID_CREDENTIALS", "Refresh token state changed concurrently.");
            }

            if (transaction != null)
            {
                await transaction.CommitAsync(ct);
            }

            await efContext.Entry(token).ReloadAsync(ct);
        }
        else
        {
            await _dbContext.RefreshTokens.AddAsync(newToken, ct);
            token.UsedAt = now;
            token.ReplacedByTokenId = newToken.Id;
            token.MarkUpdated();
            await _dbContext.SaveChangesAsync(ct);
        }

        return (newRawToken, newToken, token.User);
    }

    private async Task<Result<(string NewRawToken, RefreshToken NewToken, User User)>?> EvaluateTokenStateAsync(
        RefreshToken token,
        string rawRefreshToken,
        DateTimeOffset now,
        CancellationToken ct)
    {
        if (token.User!.Status == AccountStatus.Suspended)
        {
            return Error.Custom("AUTH_ACCOUNT_SUSPENDED", "Account is suspended.");
        }

        if (token.AuthenticationVersion != token.User.AuthenticationVersion)
        {
            return Error.Custom("AUTH_INVALID_CREDENTIALS", "Session has been revoked.");
        }

        if (token.RevokedAt != null)
        {
            return Error.Custom("AUTH_INVALID_CREDENTIALS", "Refresh token has been revoked.");
        }

        if (token.ExpiresAt <= now)
        {
            return Error.Custom("AUTH_REFRESH_TOKEN_EXPIRED", "Refresh token has expired.");
        }

        if (token.UsedAt == null)
        {
            return null;
        }

        // 60-second multi-tab grace window
        if (now - token.UsedAt.Value <= TimeSpan.FromSeconds(60) && token.ReplacedByTokenId.HasValue)
        {
            var successor = await _dbContext.RefreshTokens
                .FirstOrDefaultAsync(r => r.Id == token.ReplacedByTokenId.Value, ct);

            if (successor != null && successor.RevokedAt == null && successor.ExpiresAt > now && successor.AuthenticationVersion == token.User.AuthenticationVersion)
            {
                // Return valid successor context for concurrent tab
                return (rawRefreshToken, successor, token.User);
            }
        }

        // Outside grace window: Reuse detected -> revoke entire family!
        var familyTokens = await _dbContext.RefreshTokens
            .Where(r => r.FamilyId == token.FamilyId && r.RevokedAt == null)
            .ToListAsync(ct);

        foreach (var t in familyTokens)
        {
            t.RevokedAt = now;
            t.MarkUpdated();
        }
        await _dbContext.SaveChangesAsync(ct);

        return Error.Custom("AUTH_TOKEN_REUSE_DETECTED", "Refresh token reuse detected. Session terminated.");
    }

    public async Task RevokeFamilyAsync(string rawRefreshToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken)) return;

        var hash = HashToken(rawRefreshToken);
        var token = await _dbContext.RefreshTokens.FirstOrDefaultAsync(r => r.TokenHash == hash, ct);
        if (token == null) return;

        var familyTokens = await _dbContext.RefreshTokens
            .Where(r => r.FamilyId == token.FamilyId && r.RevokedAt == null)
            .ToListAsync(ct);

        var now = DateTimeOffset.UtcNow;
        foreach (var t in familyTokens)
        {
            t.RevokedAt = now;
            t.MarkUpdated();
        }

        await _dbContext.SaveChangesAsync(ct);
    }

    public async Task RevokeAllForUserAsync(Guid userId, CancellationToken ct = default)
    {
        var tokens = await _dbContext.RefreshTokens
            .Where(r => r.UserId == userId && r.RevokedAt == null)
            .ToListAsync(ct);

        if (tokens.Count == 0) return;

        var now = DateTimeOffset.UtcNow;
        foreach (var t in tokens)
        {
            t.RevokedAt = now;
            t.MarkUpdated();
        }

        await _dbContext.SaveChangesAsync(ct);
    }
}
