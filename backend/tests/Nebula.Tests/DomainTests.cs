using Nebula.Messaging.Application;
using Nebula.Messaging.Domain;
using Nebula.Organization.Domain;
using Nebula.Shared.Kernel;

namespace Nebula.Tests;

public class ServerRuleTests
{
    private readonly Actor _owner = new(Guid.NewGuid(), false), _mod = new(Guid.NewGuid(), false), _member = new(Guid.NewGuid(), false);

    private Server NewServer()
    {
        var server = Server.Create(_owner, "Lop", null, JoinPolicy.InviteOnly).Value;
        Assert.True(server.AddMember(_owner, _mod.UserId).IsSuccess);
        Assert.True(server.AddMember(_owner, _member.UserId).IsSuccess);
        Assert.True(server.SetRole(_owner, _mod.UserId, ServerRole.Moderator).IsSuccess);
        return server;
    }

    [Fact]
    public void A_moderator_can_remove_members_but_not_the_owner_or_change_roles()
    {
        var server = NewServer();

        Assert.Equal(ErrorType.Forbidden, server.RemoveMember(_mod, _owner.UserId).Error.Type);
        Assert.Equal(ErrorType.Forbidden, server.SetRole(_mod, _member.UserId, ServerRole.Moderator).Error.Type);
        Assert.True(server.RemoveMember(_mod, _member.UserId).IsSuccess);
    }

    [Fact]
    public void A_banned_user_cannot_come_back_until_unbanned()
    {
        var server = NewServer();
        Assert.True(server.Ban(_owner, _member.UserId, "spam").IsSuccess);

        Assert.True(server.AddMember(_owner, _member.UserId).IsFailure);
        Assert.True(server.Unban(_owner, _member.UserId).IsSuccess);
        Assert.True(server.AddMember(_owner, _member.UserId).IsSuccess);
    }

    [Fact]
    public void The_owner_must_hand_over_before_leaving()
    {
        var server = NewServer();
        Assert.True(server.Leave(_owner.UserId).IsFailure);

        Assert.True(server.AssignOwner(_owner, _mod.UserId).IsSuccess);
        Assert.Equal(ServerRole.Moderator, server.RoleOf(_owner.UserId));
        Assert.True(server.Leave(_owner.UserId).IsSuccess);
    }
}

public class MessageTests
{
    [Fact]
    public void Mentions_are_parsed_once_and_replaced_by_names()
    {
        var id = Guid.NewGuid();
        var content = $"chao <@{id}> va <@{id}>, <@khong-phai-guid>";

        Assert.Equal([id], Mentions.Parse(content));
        Assert.Equal("chao @An va @An, <@khong-phai-guid>", Mentions.ToText(content, _ => "An"));
    }

    [Fact]
    public void Only_the_sender_edits_and_a_deleted_message_loses_its_content()
    {
        var sender = Guid.NewGuid();
        var message = Message.Create(Guid.NewGuid(), sender, "xin chao", []).Value;

        Assert.True(message.Edit(Guid.NewGuid(), "sua").IsFailure);
        Assert.True(message.Delete(Guid.NewGuid(), canModerate: false).IsFailure);
        Assert.True(message.Delete(Guid.NewGuid(), canModerate: true).IsSuccess);
        Assert.Equal("", message.Content);
    }
}
