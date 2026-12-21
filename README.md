# Udyog Chamber

**The industries of a city, in one room.**

A website and admin panel for a chamber of industries (built for Jhansi). It lets the factories, traders and workers of a city find each other:

- A member directory with digital business cards.
- An opportunities board for jobs, space and suppliers.
- Events.
- Messages.
- A full admin panel for the chamber office.

It is designed for industrialists aged 40–60:

- Large type and a text size switch (A / A+ / A++).
- Hindi / English.
- Big buttons.
- Phone and WhatsApp first.

Zero dependencies. Plain Node.js with its built-in SQLite and a vanilla JS front end. No build step and no `npm install`.

---

## Quick start

Requires **Node.js 22.13 or newer**. It uses the built-in `node:sqlite`.

```bash
git clone https://github.com/Obister-ji/Chamberudhyog.git
cd Chamberudhyog
npm start
```

Open **http://localhost:4300**.

The first run creates `data/chamber.db` and fills it with demo businesses, events and posts.

| Command | What it does |
|---|---|
| `npm start` | Starts the server on port 4300 |
| `PORT=8080 npm start` | Starts the server on a different port |
| `npm run reset` | Deletes the database and uploaded photos, then re-seeds the demo data |

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin (chamber office) | `admin@chamber.local` | `admin123` |
| Business member | `ramesh@example.com` | `member123` |
| Job seeker | `rakesh@example.com` | `member123` |

The login page has a one-click button for each of these accounts.

> **Before going live:**
> 1. Change the admin password (*My profile → Change password*).
> 2. Remove the demo buttons from the login page (`public/js/pages.js`, `demo-box`).
> 3. Run behind HTTPS.

---

## What's inside

### Home: told as a story
1. **Hero.** "The industries of Jhansi, in one room." It has a hand-drawn watercolour factory skyline with animated smoke, and it fits exactly one screen.
2. **Member strip.** The names of member businesses scroll slowly under the hero.
3. **01 · Why the chamber exists.** The problem in one sentence.
4. **02 · How it works.** Three things: *Be found*, *Find what you need* and *Meet in person*. Each shows a live count and links to its page.
5. **03 · Already here.** The newest members, shown as real flip business cards.
6. **04 · Your industry belongs here.** A contact form that goes straight to the admin's enquiries inbox.

### Public pages
- **Members.** A wall of hanging business cards on a wire. Each card flips to show contact details and a **QR code** that opens the member's profile.
- **Business profile.**
  - Call, WhatsApp and Send message buttons.
  - About, products, photos and a map link.
  - **Save contact** downloads a vCard straight into the phone's contacts.
  - **Share link.**
- **Events.** Upcoming and past events, one-click registration with guests, seats left, add to Google Calendar, and cancel.
- **Opportunities board.** Hiring, looking for work, space for rent, buying / requirements, and services. Phone numbers are shown only to logged-in users.
- **Notices, About, Contact.**
- **Settings anywhere on the site.** Hindi / English toggle, text size A / A+ / A++, a floating WhatsApp help button, and a mobile menu.

### Member dashboard
- Overview.
- Business profile editor: logo and up to 6 photos, with a live preview of the member's business card.
- My posts and my events.
- Profile and password.
- A two-pane messages inbox.

### Admin panel (`#/admin`)
- An overview with counts.
- One approval queue for businesses and posts.
- Businesses: approve, feature, hide or delete.
- Posts.
- Events: create and edit, cover photo, registration list, CSV export for Excel.
- Notices, which can be pinned.
- Enquiries.
- Users: change role, suspend, reset password, delete.
- Site settings: name, contacts, moderation and categories.

---

## Project structure

```
server.js            HTTP server + JSON API (auth, uploads, vCard, all endpoints)
db.js                SQLite schema, password hashing, settings, demo seed
public/
  index.html         single-page app shell
  styles.css         all styles
  js/core.js         router, API client, header/footer, i18n wiring, toasts
  js/pages.js        public pages (home, members, profile, events, board, …)
  js/account.js      member dashboard
  js/admin.js        admin panel
  js/i18n.js         Hindi translations
  js/qr.js           tiny QR code encoder (no library)
  img/               skyline.svg (hero), footer-scene.svg (engraved footer)
data/                SQLite database (created at runtime, git-ignored)
uploads/             uploaded photos (created at runtime, git-ignored)
```

## Tech and security

- **Backend:** Node `http` and `node:sqlite` (WAL mode). No frameworks and no packages.
- **Frontend:** a vanilla JS single-page app with a hash router.
  - Fonts: Newsreader (serif headings) and Inter, plus Noto Devanagari for Hindi.
  - The SVG artwork is hand-built.
- **Security:**
  - Passwords are hashed with scrypt.
  - Sessions use HttpOnly, SameSite cookies.
  - Changes are accepted only as JSON requests, which guards against CSRF.
  - Logins are rate-limited.
  - Uploads are checked by their file signature, not just by extension.
  - All output is HTML-escaped.
  - Businesses and posts go through admin moderation.
