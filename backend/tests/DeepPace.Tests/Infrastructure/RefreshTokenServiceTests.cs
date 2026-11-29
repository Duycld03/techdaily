using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using DeepPace.Domain.Entities;
using DeepPace.Infrastructure.Persistence;
using DeepPace.Infrastructure.Services;
using Xunit;

namespace DeepPace.Tests.Infrastructure;

public class RefreshTokenServiceTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly DbContextOptions<DeepPaceDbContext> _options;
    private readonly Guid _userId = Guid.NewGuid();

    public RefreshTokenServiceTests()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        _connection.Open();
        _options = new DbContextOptionsBuilder<DeepPaceDbContext>().UseSqlite(_connection).Options;
        using var db = new DeepPaceDbContext(_options);
        db.Database.EnsureCreated();

        // Seed user
        var user = new User
        {
            Id = _userId,
            Email = "refresh_test@deeppace.test",
            Name = "Refresh Tester",
            PasswordHash = "mock-hash",
            PreferredLocale = "en"
        };
        db.Users.Add(user);
        db.SaveChanges();
    }

    public void Dispose() => _connection.Dispose();

    private RefreshTokenService NewService(DeepPaceDbContext? db = null)
    {
        return new RefreshTokenService(db ?? new DeepPaceDbContext(_options));
    }

    [Fact]
    public async Task RotateTokenAsync_Within60SecondsGraceWindow_ReturnsSuccessor()
    {
        using var db = new DeepPaceDbContext(_options);
        var svc = NewService(db);

        // 1. Issue initial token
        var (rawToken1, token1) = await svc.IssueTokenAsync(_userId);

        // 2. Rotate token first time (creates successor token2)
        var rotate1 = await svc.RotateTokenAsync(rawToken1);
        rotate1.IsSuccess.Should().BeTrue();
        var (_, token2, _) = rotate1.Value;

        // 3. Simulate 30 seconds elapsed (within 60-second grace window)
        var updatedToken1 = await db.RefreshTokens.FindAsync(token1.Id);
        updatedToken1!.UsedAt = DateTimeOffset.UtcNow.AddSeconds(-30);
        await db.SaveChangesAsync();

        // 4. Concurrent tab rotates with the same old rawToken1
        var rotate2 = await svc.RotateTokenAsync(rawToken1);
        rotate2.IsSuccess.Should().BeTrue();
        rotate2.Value.NewToken.Id.Should().Be(token2.Id);

        // Verify family was NOT revoked
        var familyTokens = await db.RefreshTokens.Where(t => t.FamilyId == token1.FamilyId).ToListAsync();
        familyTokens.Should().OnlyContain(t => t.RevokedAt == null);
    }

    [Fact]
    public async Task RotateTokenAsync_Outside60SecondsGraceWindow_RevokesEntireFamily()
    {
        using var db = new DeepPaceDbContext(_options);
        var svc = NewService(db);

        // 1. Issue initial token
        var (rawToken1, token1) = await svc.IssueTokenAsync(_userId);

        // 2. Rotate token first time
        var rotate1 = await svc.RotateTokenAsync(rawToken1);
        rotate1.IsSuccess.Should().BeTrue();

        // 3. Simulate 65 seconds elapsed (outside 60-second grace window)
        var updatedToken1 = await db.RefreshTokens.FindAsync(token1.Id);
        updatedToken1!.UsedAt = DateTimeOffset.UtcNow.AddSeconds(-65);
        await db.SaveChangesAsync();

        // 4. Token reuse attempt with old rawToken1
        var rotate2 = await svc.RotateTokenAsync(rawToken1);
        rotate2.IsFailure.Should().BeTrue();
        rotate2.Error.Code.Should().Be("AUTH_TOKEN_REUSE_DETECTED");

        // Verify entire family is now revoked
        var familyTokens = await db.RefreshTokens.Where(t => t.FamilyId == token1.FamilyId).ToListAsync();
        familyTokens.Should().OnlyContain(t => t.RevokedAt != null);
    }

    [Fact]
    public async Task RotateTokenAsync_WhenClaimedConcurrentlyBeforeCommit_DoesNotLeaveOrphanedSuccessor()
    {
        using var db1 = new DeepPaceDbContext(_options);
        using var db2 = new DeepPaceDbContext(_options);
        var svc1 = NewService(db1);
        var svc2 = NewService(db2);

        var (rawToken1, token1) = await svc1.IssueTokenAsync(_userId);

        // Simulate a concurrent caller rotating token1 after svc2 already loaded it
        var staleContextToken = await db2.RefreshTokens
            .Include(r => r.User)
            .FirstAsync(r => r.Id == token1.Id);
        staleContextToken.Should().NotBeNull();

        var firstRotation = await svc1.RotateTokenAsync(rawToken1);
        firstRotation.IsSuccess.Should().BeTrue();

        // Now rotate via db2 where the tracked entity still had UsedAt == null in memory
        var secondRotation = await svc2.RotateTokenAsync(rawToken1);
        secondRotation.IsSuccess.Should().BeTrue("within 60s grace window the reload path returns the existing successor");
        secondRotation.Value.NewToken.Id.Should().Be(firstRotation.Value.NewToken.Id);

        // Exactly 2 tokens should exist in this family (token1 + single successor), zero orphans
        var familyTokens = await db1.RefreshTokens.Where(t => t.FamilyId == token1.FamilyId).ToListAsync();
        familyTokens.Should().HaveCount(2);
    }
}
