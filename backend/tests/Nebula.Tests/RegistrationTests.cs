using Nebula.Identity.Domain;

namespace Nebula.Tests;

public class PendingRegistrationTests
{
    private static readonly DateTime Now = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    private static (PendingRegistration Pending, string Code) Start()
    {
        var (pending, _, code) = PendingRegistration.Start("a@gmail.com", "An", null, "hash", Now);
        return (pending, code);
    }

    private static string Wrong(string code) => code == "000000" ? "111111" : "000000";

    [Fact]
    public void The_right_code_works_until_it_expires()
    {
        var (pending, code) = Start();

        Assert.Equal(6, code.Length);
        Assert.NotEqual(code, pending.CodeHash);
        Assert.True(pending.Confirm(code, Now.AddMinutes(9)).IsSuccess);
        Assert.Equal("Auth.CodeExpired", pending.Confirm(code, Now.AddMinutes(10)).Error.Code);
    }

    [Fact]
    public void Five_wrong_guesses_lock_the_code_until_a_new_one_is_sent()
    {
        var (pending, code) = Start();
        for (var i = 0; i < PendingRegistration.MaxAttempts; i++)
            Assert.Equal("Auth.WrongCode", pending.Confirm(Wrong(code), Now).Error.Code);

        Assert.Equal("Auth.TooManyAttempts", pending.Confirm(code, Now).Error.Code);
        Assert.True(pending.WaitBeforeResend(Now.AddSeconds(30)) > TimeSpan.Zero);
        var next = pending.NewCode(Now.AddMinutes(1));
        Assert.True(pending.Confirm(next, Now.AddMinutes(2)).IsSuccess);
    }
}
