<!DOCTYPE html>
<html lang="sv">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Temprigg1 - Anslagstavla</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 20px;
        }
        .container {
            max-width: 600px;
            margin: 0 auto;
        }
        .card {
            background: white;
            border-radius: 15px;
            padding: 25px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.2);
            margin-bottom: 20px;
        }
        h1 {
            color: #667eea;
            margin-bottom: 20px;
            text-align: center;
        }
        textarea {
            width: 100%;
            padding: 12px;
            border: 2px solid #e5e7eb;
            border-radius: 10px;
            font-size: 16px;
            resize: vertical;
            min-height: 80px;
        }
        button {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            border: none;
            padding: 12px 30px;
            border-radius: 10px;
            font-size: 16px;
            font-weight: bold;
            cursor: pointer;
            margin-top: 10px;
            width: 100%;
        }
        button:hover {
            transform: translateY(-2px);
        }
        .message {
            background: #f8f9fa;
            padding: 15px;
            border-radius: 8px;
            margin-bottom: 10px;
        }
        .message.new {
            background: #dcfce7;
            border-left: 4px solid #10b981;
        }
        .time {
            color: #6b7280;
            font-size: 0.9em;
            margin-top: 5px;
        }
        .back {
            color: white;
            text-decoration: none;
            display: inline-block;
            margin-bottom: 20px;
        }
    </style>
</head>
<body>
    <div class="container">
        <a href="/" class="back">← Tillbaka till dashboard</a>

        <div class="card">
            <h1>📝 Anslagstavla</h1>

            <?php
            $file = 'messages.txt';

            // Hantera ny meddelande
            if ($_SERVER['REQUEST_METHOD'] === 'POST' && !empty($_POST['message'])) {
                $message = strip_tags($_POST['message']);
                $timestamp = date('Y-m-d H:i');
                $entry = $timestamp . '|' . $message . PHP_EOL;

                // Lägg till i början av filen
                $current = file_exists($file) ? file_get_contents($file) : '';
                file_put_contents($file, $entry . $current);

                echo '<div class="message new">✅ Meddelandet har sparats!</div>';
            }
            ?>

            <form method="POST">
                <textarea name="message" placeholder="Skriv ditt meddelande här..." required></textarea>
                <button type="submit">Skicka meddelande</button>
            </form>
        </div>

        <div class="card">
            <h2 style="color: #667eea; margin-bottom: 20px;">Senaste meddelanden</h2>

            <?php
            if (file_exists($file)) {
                $messages = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
                $count = 0;

                foreach ($messages as $line) {
                    if ($count++ >= 10) break; // Max 10 meddelanden

                    $parts = explode('|', $line, 2);
                    if (count($parts) == 2) {
                        echo '<div class="message">';
                        echo '<div>' . htmlspecialchars($parts[1]) . '</div>';
                        echo '<div class="time">📅 ' . htmlspecialchars($parts[0]) . '</div>';
                        echo '</div>';
                    }
                }

                if ($count == 0) {
                    echo '<p style="color: #6b7280;">Inga meddelanden än</p>';
                }
            } else {
                echo '<p style="color: #6b7280;">Inga meddelanden än</p>';
            }
            ?>
        </div>
    </div>
</body>
</html>