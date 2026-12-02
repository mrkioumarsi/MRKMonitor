# MRKMonitor

مانیتورینگ سرورهای لینوکس با پنل فارسی و انگلیسی، نصب روی cPanel، و بروزرسانی از گیت‌هاب. روی PHP 8 و MySQL کار می‌کند. Composer و git روی سرور لازم نیست.

Linux server monitoring with a Persian and English admin panel, a cPanel installer, and updates from GitHub. It runs on PHP 8 and MySQL.

- داشبورد سلامت سرورها و آمار بازدید صفحه
- افزودن سرور، کلید API، و دستور نصب ایجنت
- CPU، حافظه، دیسک، Load، Uptime، و سرویس‌های systemd
- پنل مدیر با حالت روشن و تیره
- بروزرسانی و نصب مجدد نسخه فعلی از گیت‌هاب

## Install on cPanel

1. Set the domain to **PHP 8.0 or newer** and turn on `pdo_mysql`, `zip`, and `curl`.
2. In **MySQL Databases**, create a database and a user, then give that user **All Privileges** on the database. Keep the host (usually `localhost`), the full database name, the full username, and the password. cPanel adds your account name in front of the database name and the username.
3. Upload `MRKMonitor-cpanel.zip` in **File Manager** to `public_html` (or the addon domain root) and extract it. `index.php` must sit in that folder, next to `admin`, `inc`, `install`, `api`, and `agent`. If the zip created an extra folder, move the files up.
4. Open `https://your-domain.example/install/`. Enter the database details, an admin username (3 to 30 letters or digits), and an admin password (at least 10 characters), then click **Install**.
5. Open `https://your-domain.example/admin/` and sign in. If the `install` folder is still there, delete it. If you add icons later, set the `uploads` folder to `755`.

The installer creates the tables, writes `inc/config.php`, and deletes itself. `inc/config.php` holds the database password. Do not share that file or commit it. The sample without secrets is `inc/config.sample.php`.

On each Linux server, open the server in the panel and run the shown command as root. The agent needs systemd and curl. Memory figures from `/proc/meminfo` are kibibytes. Disk figures are bytes.

## Update from the admin panel

1. Sign in at `/admin/`.
2. Open **Settings**.
3. Use **Update from GitHub** when a newer release exists.
4. Use **Reinstall current version** to install the latest release again when the site is already on that version.

The update downloads the release zip over HTTPS and replaces the site files. It keeps these in place:

- `inc/config.php`
- everything inside `uploads`
- the existing root `.htaccess`, so a cPanel PHP handler is not removed

The server needs PHP `ZipArchive`. It does not need shell access or a `git` binary.

## License

MRKMonitor is free and open source under the [MIT License](LICENSE).
