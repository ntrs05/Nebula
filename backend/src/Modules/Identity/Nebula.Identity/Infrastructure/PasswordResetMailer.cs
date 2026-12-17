using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Nebula.Identity.Application;

namespace Nebula.Identity.Infrastructure;

// gửi thư đặt lại mật khẩu qua SMTP. Chưa cấu hình SMTP thì chỉ in liên kết ra log (môi trường Development).
internal sealed class SmtpPasswordResetMailer(IConfiguration cfg, IHostEnvironment env, ILogger<SmtpPasswordResetMailer> log) : IPasswordResetMailer
{
    public void Send(string email, string displayName, string token)
    {
        var appUrl = string.IsNullOrWhiteSpace(cfg["App:Url"]) ? "http://localhost:5173" : cfg["App:Url"]!.TrimEnd('/');
        var link = $"{appUrl}/reset-password?token={Uri.EscapeDataString(token)}";

        var host = cfg["Smtp:Host"];
        if (string.IsNullOrWhiteSpace(host))
        {
            if (env.IsDevelopment()) log.LogWarning("Chưa cấu hình SMTP. Liên kết đặt lại mật khẩu cho {Email}: {Link}", email, link);
            else log.LogError("Chưa cấu hình SMTP nên không gửi được thư đặt lại mật khẩu.");
            return;
        }
        // chạy nền: thời gian phản hồi không tiết lộ email có tồn tại hay không
        _ = Task.Run(async () =>
        {
            try
            {
                using var client = new SmtpClient(host, int.TryParse(cfg["Smtp:Port"], out var port) ? port : 587) { EnableSsl = true };
                if (!string.IsNullOrWhiteSpace(cfg["Smtp:User"])) client.Credentials = new NetworkCredential(cfg["Smtp:User"], cfg["Smtp:Password"]);
                var from = string.IsNullOrWhiteSpace(cfg["Smtp:From"]) ? cfg["Smtp:User"] : cfg["Smtp:From"];
                using var message = new MailMessage(from!, email, "Đặt lại mật khẩu Nebula",
                    $"Chào {displayName},\n\nMở liên kết sau để đặt mật khẩu mới (hết hạn sau 30 phút):\n{link}\n\nNếu bạn không yêu cầu, hãy bỏ qua thư này.");
                await client.SendMailAsync(message);
            }
            catch (Exception ex) { log.LogError(ex, "Gửi thư đặt lại mật khẩu thất bại"); }
        });
    }
}
