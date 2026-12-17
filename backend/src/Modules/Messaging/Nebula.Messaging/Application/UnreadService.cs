using Nebula.Messaging.Domain;
using Nebula.Shared.Contracts;

namespace Nebula.Messaging.Application;

public sealed record ChannelUnreadDto(Guid ChannelId, Guid ServerId, int Count, int Mentions);

// số tin chưa đọc của các kênh chữ (chat 1-1 đã có HasUnread riêng)
public sealed class UnreadService(
    IConversationRepository conversations, IMessageRepository messages, IOrganizationApi organization, ConversationAccess access)
{
    public const int Cap = 99;

    public async Task<IReadOnlyList<ChannelUnreadDto>> ListAsync(Guid userId, CancellationToken ct)
    {
        var result = new List<ChannelUnreadDto>();
        foreach (var (serverId, joinedAt) in await organization.GetJoinedServersAsync(userId, ct))
            foreach (var channel in (await conversations.ListChannelsAsync(serverId, ct)).Where(c => c.Kind == ChannelKind.Text))
            {
                if (channel.IsPrivate && await access.CheckAsync(channel.Id, userId, ct) is not { CanRead: true }) continue;
                // chưa mở kênh lần nào thì tính từ lúc vào server
                var since = (await conversations.GetMemberAsync(channel.Id, userId, ct))?.LastReadAt ?? joinedAt;
                var (count, mentions) = await messages.CountSinceAsync(channel.Id, userId, since, Cap, ct);
                if (count > 0) result.Add(new ChannelUnreadDto(channel.Id, serverId, count, mentions));
            }
        return result;
    }
}
