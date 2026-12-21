using Nebula.Messaging.Domain;
using Nebula.Shared.Contracts;

namespace Nebula.Messaging.Application;

public sealed class MessageDtoFactory(IIdentityApi identity, IConversationRepository conversations, IMessageRepository repository)
{
    private const int PreviewLength = 120;

    public async Task<IReadOnlyList<MessageDto>> ToDtosAsync(IReadOnlyList<Message> messages, IReadOnlySet<Guid>? pinned, CancellationToken ct)
    {
        if (messages.Count == 0) return [];
        var replyIds = messages.Where(m => m.ReplyToId != null).Select(m => m.ReplyToId!.Value).Distinct().ToList();
        var replied = replyIds.Count == 0 ? [] : (await repository.ListByIdsAsync(replyIds, ct)).ToDictionary(m => m.Id);

        // tên người gửi, người được nhắc và người viết tin được trả lời
        var userIds = messages.Select(m => m.SenderId)
            .Concat(messages.SelectMany(m => Mentions.Parse(m.Content)))
            .Concat(replied.Values.Select(m => m.SenderId))
            .Concat(replied.Values.SelectMany(m => Mentions.Parse(m.Content)))
            .Where(id => id != BotIdentity.Id).Distinct().ToList();
        var users = await identity.GetUsersAsync(userIds, ct);
        var serverOf = new Dictionary<Guid, Guid?>();
        foreach (var id in messages.Select(m => m.ConversationId).Distinct())
            serverOf[id] = (await conversations.GetAsync(id, ct))?.ServerId;

        return messages.Select(m => MessageDto.From(m, pinned?.Contains(m.Id) ?? false) with
        {
            ServerId = serverOf[m.ConversationId],
            Author = AuthorOf(users, m.SenderId),
            MentionedUsers = Mentions.Parse(m.Content).Where(users.ContainsKey).Select(id => new MentionDto(id, users[id].DisplayName)).ToList(),
            ReplyTo = m.ReplyToId is Guid r && replied.TryGetValue(r, out var original) && original.ConversationId == m.ConversationId
                ? Preview(original, users)
                : null
        }).ToList();
    }

    private static ReplyPreviewDto Preview(Message original, IReadOnlyDictionary<Guid, UserSummary> users)
    {
        var text = Mentions.ToText(original.Content, id => users.TryGetValue(id, out var u) ? u.DisplayName : null);
        if (text.Length > PreviewLength) text = text[..PreviewLength] + "…";
        return new ReplyPreviewDto(original.Id, AuthorOf(users, original.SenderId).DisplayName, text, original.IsDeleted);
    }

    public async Task<MessageDto> ToDtoAsync(Message message, bool isPinned, CancellationToken ct)
        => (await ToDtosAsync([message], isPinned ? new HashSet<Guid> { message.Id } : null, ct))[0];

    public static AuthorDto AuthorOf(IReadOnlyDictionary<Guid, UserSummary> users, Guid id)
        => id == BotIdentity.Id ? new AuthorDto(id, BotIdentity.DisplayName, BotIdentity.Username, null)
        : users.TryGetValue(id, out var u) ? new AuthorDto(u.Id, u.DisplayName, u.Username, u.AvatarUrl) : new AuthorDto(id, "Người dùng đã xóa", "", null);
}
