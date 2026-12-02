# MRKMonitor

Linux server monitoring. The site root is the admin panel. English only. It runs on PHP 8 and MySQL. Composer and git are not required on the server.

- Dashboard with six status tiles (all, healthy, warning, critical, offline, pending), add-server, and the server list
- A monitoring page for each server
- CPU, memory, disk, load, uptime, and systemd services
- Optional Google Authenticator. A switch in Settings turns it on or off. While it is on, deleting a server asks for a code
- Installable PWA, blocked from search engines
- Update or reinstall the current version from GitHub

## Install on cPanel

1. Set the domain to **PHP 8.0 or newer** and turn on `pdo_mysql`, `zip`, and `curl`.
2. In **MySQL Databases**, create a database and a user, then give that user **All Privileges** on the database. Keep the host (usually `localhost`), the full database name, the full username, and the password. cPanel adds your account name in front of the database name and the username.
3. Upload `MRKMonitor-cpanel.zip` in **File Manager** to `public_html` (or the addon domain root) and extract it. `index.php` must sit in that folder, next to `admin`, `inc`, `install`, `api`, and `agent`. If the zip created an extra folder, move the files up.
4. Open `https://your-domain.example/install/`. Enter the database details, an admin username (3 to 30 letters or digits), and an admin password (at least 10 characters), then click **Install**.
5. Open `https://your-domain.example/` and sign in. If the `install` folder is still there, delete it. On a phone, use the browser menu and choose Add to Home Screen. The panel does not zoom, and it sends `noindex` so search engines are not invited in.

The installer creates the tables, writes `inc/config.php`, and deletes itself. `inc/config.php` holds the database password. Do not share that file or commit it. The sample without secrets is `inc/config.sample.php`.

On each Linux server, open the server in the panel and run the install command as root. The command includes how often the agent sends logs. The agent needs systemd and curl. After that, these commands on the server talk to the panel and replace the local scripts:

- `sudo mrkmonitor --status` prints whether the service is running and the last report result
- `sudo mrkmonitor --update` downloads the current agent from the panel and restarts it if it is running
- `sudo mrkmonitor --reinstall` downloads it again, writes the service, and starts it
- `sudo mrkmonitor --uninstall` removes the agent, the service, and the saved API key
- `sudo mrkmonitor --stop` and `sudo mrkmonitor --start` stop and start the service

Memory figures from `/proc/meminfo` are kibibytes. Disk figures are bytes.

## Update from the admin panel

1. Sign in at `/`.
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
