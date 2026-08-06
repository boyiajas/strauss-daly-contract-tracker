<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $subjectLine }}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
        <tr>
            <td style="padding:24px 28px;background:linear-gradient(135deg,#0f172a,#155e75);color:#ffffff;">
                <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:700;opacity:0.85;">
                    Strauss Daly Contract Management
                </p>
                <h1 style="margin:0;font-size:26px;line-height:1.3;font-weight:700;">{{ $headline }}</h1>
            </td>
        </tr>
        <tr>
            <td style="padding:28px;">
                <p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:#334155;">Dear Recipient,</p>

                @foreach ($bodyLines as $line)
                    <p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#334155;">{{ $line }}</p>
                @endforeach

                @if (!empty($detailRows))
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:24px 0;border-collapse:collapse;">
                        @foreach ($detailRows as $label => $value)
                            <tr>
                                <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:700;color:#64748b;width:34%;vertical-align:top;">{{ $label }}</td>
                                <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;font-size:14px;color:#0f172a;vertical-align:top;">{{ $value }}</td>
                            </tr>
                        @endforeach
                    </table>
                @endif

                @if ($actionUrl && $actionLabel)
                    <p style="margin:28px 0 0;">
                        <a href="{{ $actionUrl }}" style="display:inline-block;padding:12px 18px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:700;">
                            {{ $actionLabel }}
                        </a>
                    </p>
                @endif

                <p style="margin:28px 0 0;font-size:15px;line-height:1.7;color:#334155;">Kind regards,<br>Strauss Daly Contract Management System</p>
            </td>
        </tr>
    </table>
</body>
</html>
