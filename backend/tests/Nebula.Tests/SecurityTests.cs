using Nebula.Identity.Domain;
using Nebula.Media.Application;
using Nebula.Media.Domain;
using Nebula.Shared.Contracts;
using Nebula.Shared.Kernel;

namespace Nebula.Tests;

public class AccountLinkingTests
{
    [Fact]
    public void Google_login_removes_password_set_by_someone_who_never_proved_the_email()
    {
        var user = User.RegisterWithPassword("victim@example.com", "Ke gian", null, "hash", SystemRole.Member);

        var takeover = user.LinkGoogle("google-sub");

        Assert.True(takeover);
        Assert.False(user.HasPassword);
        Assert.Equal(1, user.SessionStamp);
        Assert.Equal("google-sub", user.GoogleSubject);
    }

    [Fact]
    public void Google_login_keeps_password_once_email_is_verified()
    {
        var user = User.RegisterWithPassword("me@example.com", "Toi", null, "hash", SystemRole.Member);
        user.ConfirmEmail();   // vd đã đặt lại mật khẩu qua thư

        Assert.False(user.LinkGoogle("google-sub"));
        Assert.True(user.HasPassword);
        Assert.Equal(0, user.SessionStamp);
    }

    [Fact]
    public void Reconnecting_keeps_the_status_the_user_chose()
    {
        var user = User.Register("me@example.com", "sub", "Toi", null, SystemRole.Member);
        user.SetStatus(UserStatus.DoNotDisturb);

        user.Disconnect();
        Assert.Equal(UserStatus.Offline, user.Status);
        user.Connect();

        Assert.Equal(UserStatus.DoNotDisturb, user.Status);
    }

    [Fact]
    public void A_used_or_expired_token_cannot_be_used()
    {
        var (token, raw) = UserToken.Issue(Guid.NewGuid(), TokenPurpose.Refresh, TimeSpan.FromMinutes(1));

        Assert.Equal(UserToken.Hash(raw), token.TokenHash);
        Assert.NotEqual(raw, token.TokenHash);
        Assert.True(token.IsUsable(DateTime.UtcNow));
        Assert.False(token.IsUsable(DateTime.UtcNow.AddMinutes(2)));
        token.MarkUsed();
        Assert.False(token.IsUsable(DateTime.UtcNow));
    }
}

public class FileAccessTests
{
    private static readonly Guid Owner = Guid.NewGuid(), Reader = Guid.NewGuid(), Stranger = Guid.NewGuid();

    [Fact]
    public async Task Only_the_owner_and_people_who_can_read_the_message_may_download()
    {
        var file = StoredFile.Create(Owner, "bai-tap.pdf", "application/pdf", 10).Value;
        var service = new MediaService(new OneFile(file), new MemoryStore(), null!, new MediaOptions(100, 1000), null!, new ReadableBy(Reader));

        Assert.True((await service.OpenAsync(Owner, file.Id, default)).IsSuccess);
        Assert.True((await service.OpenAsync(Reader, file.Id, default)).IsSuccess);
        Assert.Equal(ErrorType.NotFound, (await service.OpenAsync(Stranger, file.Id, default)).Error.Type);
    }

    private sealed class OneFile(StoredFile file) : IStoredFileRepository
    {
        public Task<StoredFile?> GetAsync(Guid id, CancellationToken ct) => Task.FromResult(id == file.Id ? file : null);
        public Task<IReadOnlyList<StoredFile>> ListByOwnerAsync(Guid ownerId, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<StoredFile>> GetOwnedAsync(Guid ownerId, IReadOnlyCollection<Guid> ids, CancellationToken ct) => throw new NotSupportedException();
        public Task<long> SumSizeAsync(Guid ownerId, CancellationToken ct) => throw new NotSupportedException();
        public Task AddAsync(StoredFile f, CancellationToken ct) => throw new NotSupportedException();
        public void Remove(StoredFile f) => throw new NotSupportedException();
        public Task<StorageQuota?> GetQuotaAsync(Guid userId, CancellationToken ct) => throw new NotSupportedException();
        public Task AddQuotaAsync(StorageQuota quota, CancellationToken ct) => throw new NotSupportedException();
    }

    private sealed class MemoryStore : IFileStore
    {
        public Task SaveAsync(string key, Stream content, CancellationToken ct) => Task.CompletedTask;
        public Stream? OpenRead(string key) => new MemoryStream();
        public void Delete(string key) { }
    }

    private sealed class ReadableBy(Guid reader) : IMessagingApi
    {
        public Task<bool> CanAccessFileAsync(Guid userId, Guid fileId, CancellationToken ct = default) => Task.FromResult(userId == reader);
        public Task<RecentChat> GetRecentChatAsync(Guid userId, Guid conversationId, int limit, DateTime? since = null, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<bool> PostAsBotAsync(Guid requesterId, Guid conversationId, string content, Guid? replyToId = null, CancellationToken ct = default) => throw new NotSupportedException();
    }
}
