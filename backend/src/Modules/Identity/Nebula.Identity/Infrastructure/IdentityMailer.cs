using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Nebula.Identity.Application;

namespace Nebula.Identity.Infrastructure;

// gửi thư (mã OTP, đặt lại mật khẩu) qua SMTP. Chưa cấu hình SMTP thì chỉ in ra log, và chỉ ở môi trường Development.
internal sealed class SmtpIdentityMailer(IConfiguration cfg, IHostEnvironment env, ILogger<SmtpIdentityMailer> log) : IIdentityMailer
{
    private bool HasSmtp => !string.IsNullOrWhiteSpace(cfg["Smtp:Host"]);

    public bool IsAvailable => HasSmtp || env.IsDevelopment();

    public async Task<bool> SendVerificationCodeAsync(string email, string displayName, string code, CancellationToken ct)
    {
        if (!HasSmtp)
        {
            if (!env.IsDevelopment()) return false;
            log.LogWarning("Chưa cấu hình SMTP. Mã xác minh cho {Email}: {Code}", email, code);
            return true;
        }
        return await TrySendAsync(email, "Mã xác minh Nebula",
            $"Chào {displayName},\n\nMã xác minh đăng ký của bạn là: {code}\nMã hết hạn sau 10 phút. Không đưa mã này cho ai.\n\nNếu bạn không đăng ký, hãy bỏ qua thư này.", ct);
    }

    public void SendPasswordReset(string email, string displayName, string token)
    {
        var appUrl = string.IsNullOrWhiteSpace(cfg["App:Url"]) ? "http://localhost:5173" : cfg["App:Url"]!.TrimEnd('/');
        var link = $"{appUrl}/reset-password?token={Uri.EscapeDataString(token)}";
        if (!HasSmtp)
        {
            if (env.IsDevelopment()) log.LogWarning("Chưa cấu hình SMTP. Liên kết đặt lại mật khẩu cho {Email}: {Link}", email, link);
            else log.LogError("Chưa cấu hình SMTP nên không gửi được thư đặt lại mật khẩu.");
            return;
        }
        // chạy nền: thời gian phản hồi không tiết lộ email có tồn tại hay không
        _ = Task.Run(() => TrySendAsync(email, "Đặt lại mật khẩu Nebula",
            $"Chào {displayName},\n\nMở liên kết sau để đặt mật khẩu mới (hết hạn sau 30 phút):\n{link}\n\nNếu bạn không yêu cầu, hãy bỏ qua thư này.", CancellationToken.None));
    }

    private async Task<bool> TrySendAsync(string to, string subject, string body, CancellationToken ct)
    {
        try
        {
            using var client = new SmtpClient(cfg["Smtp:Host"], int.TryParse(cfg["Smtp:Port"], out var port) ? port : 587)
            {
                EnableSsl = cfg["Smtp:Ssl"] != "false"
            };
            if (!string.IsNullOrWhiteSpace(cfg["Smtp:User"])) client.Credentials = new NetworkCredential(cfg["Smtp:User"], cfg["Smtp:Password"]);
            var from = string.IsNullOrWhiteSpace(cfg["Smtp:From"]) ? cfg["Smtp:User"] : cfg["Smtp:From"];
            using var message = new MailMessage(from!, to, subject, body);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(20));
            await client.SendMailAsync(message, timeout.Token);
            return true;
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Gửi email thất bại");
            return false;
        }
    }
}
