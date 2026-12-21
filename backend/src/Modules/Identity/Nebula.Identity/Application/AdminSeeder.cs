using Nebula.Identity.Domain;

namespace Nebula.Identity.Application;

// tạo sẵn tài khoản admin từ ADMIN_EMAILS + ADMIN_PASSWORD (không cho đăng ký công khai bằng email admin)
public sealed class AdminSeeder(
    IAdminPolicy admins, IUserRepository users, IUserTokenRepository tokens, IPasswordHasher hasher,
    UserTagService tags, IIdentityUnitOfWork uow)
{
    public async Task SeedAsync(string? password, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(password)) return;
        if (password.Length < 8) throw new InvalidOperationException("ADMIN_PASSWORD phải dài tối thiểu 8 ký tự.");

        foreach (var email in admins.Emails)
        {
            var user = await users.GetByEmailAsync(email, ct);
            if (user is null)
            {
                user = User.RegisterWithPassword(email, "Admin", null, hasher.Hash(password), SystemRole.Admin);
                user.ConfirmEmail();
                await tags.AssignAsync(user, ct);
                await users.AddAsync(user, ct);
            }
            else if (!user.IsAdmin)
            {
                // tài khoản chưa xác minh có thể do người khác đăng ký trước: thay mật khẩu và đăng xuất hết
                if (!user.EmailVerified) user.SetPasswordHash(hasher.Hash(password));
                user.ConfirmEmail();
                user.PromoteToAdmin();
                user.RevokeSessions();
                await tokens.RevokeAllAsync(user.Id, TokenPurpose.Refresh, ct);
            }
            await uow.SaveChangesAsync(ct);
        }
    }
}
