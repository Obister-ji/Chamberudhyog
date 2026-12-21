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

Plain Node.js with **MongoDB** and a vanilla JS front end. No build step. The only package is the official `mongodb` driver.

---

## Setup: connect MongoDB

The site keeps everything (members, events, posts, messages, uploaded photos) in MongoDB. A free **MongoDB Atlas** cluster is enough.

1. Create a free account at [mongodb.com/atlas](https://www.mongodb.com/atlas) and create a free **M0** cluster (region: Mumbai).
2. **Database Access** → add a database user with a username and password.
3. **Network Access** → allow `0.0.0.0/0`. Vercel's servers change IP, so a fixed list will not work.
4. **Connect → Drivers** → copy the connection string. It looks like `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/`.
5. Keep this string secret. **Never put it in the code or commit it.** It only goes in:
   - your local `.env` file (copy `.env.example` to `.env`; `.env` is git-ignored), and
   - your host's environment variables (Vercel: *Project → Settings → Environment Variables*).

| Variable | Value |
|---|---|
| `MONGODB_URI` | the connection string from step 4 |
| `MONGODB_DB` | optional database name, default `chamber` |

The first time the site connects to an empty database it creates the indexes and fills in demo businesses, events and posts.

## Run it on your computer

Requires **Node.js 20.12 or newer**.

```bash
git clone https://github.com/Obister-ji/Chamberudhyog.git
cd Chamberudhyog
npm install
cp .env.example .env     # then paste your MONGODB_URI into .env
npm start
```

Open **http://localhost:4300**.

| Command | What it does |
|---|---|
| `npm start` | Starts the website using the database in `MONGODB_URI` |
| `npm run dev` | Starts with a temporary in-memory MongoDB, no Atlas needed. Data is lost when it stops. Good for trying things out. |
| `PORT=8080 npm start` | Uses a different port |

To start the live database from scratch, delete the `chamber` database in Atlas (*Browse Collections*). It is re-seeded on the next start.

## Deploy on Vercel (full website)

1. Import this repository in Vercel.
2. Add `MONGODB_URI` (and optionally `MONGODB_DB`) under *Settings → Environment Variables*.
3. Deploy. `vercel.json` serves `public/` as the website and sends every `/api/*` and `/uploads/*` request to one serverless function (`api/index.js`).

Login, joining, posting, event registration, messages, photo uploads and the admin panel all work on Vercel, because nothing is stored on the server's disk.

It also runs on any Node host (Render, Railway, a VPS) with `npm start`.

### Demo fallback

`public/js/config.js` has `backend: 'auto'`. If the API does not answer (for example `MONGODB_URI` is not set yet), the site falls back to a read-only demo built from `public/demo-data.json`, with a strip at the top saying login and forms are turned off.

| `backend` | Behaviour |
|---|---|
| `'auto'` (default) | Live database when it answers, otherwise the demo |
| `true` | Always the live database |
| `false` | Always the read-only demo (pure static hosting, no database) |

To refresh the demo snapshot, run the site (`npm run dev`), then `node tools/export-demo-data.js`, and commit `public/demo-data.json`.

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
server.js            local / self-hosted server: website files + API (npm start)
app.js               JSON API on MongoDB (auth, uploads, vCard, every endpoint)
db.js                MongoDB connection, indexes, password hashing, settings, demo seed
api/index.js         Vercel serverless function (runs app.js)
vercel.json          Vercel config: public/ as the site, /api and /uploads to the function
.env.example         template for MONGODB_URI (copy to .env, never commit .env)
tools/
  export-demo-data.js  rebuilds public/demo-data.json from a running full server
public/
  index.html         single-page app shell
  demo-data.json     read-only snapshot used by the static demo
  styles.css         all styles
  js/config.js       backend: 'auto' (live, demo fallback) / true / false
  js/static.js       demo mode: answers page data from demo-data.json, blocks saving
  js/core.js         router, API client, header/footer, i18n wiring, toasts
  js/pages.js        public pages (home, members, profile, events, board, …)
  js/account.js      member dashboard
  js/admin.js        admin panel
  js/i18n.js         Hindi translations
  js/qr.js           tiny QR code encoder (no library)
  img/               skyline.svg (hero), footer-scene.svg (engraved footer)
```

## Tech and security

- **Backend:** Node `http` and MongoDB (official `mongodb` driver). No frameworks. Uploaded photos are stored in MongoDB, so the site works on hosts without a disk. Expired sessions are removed by a MongoDB TTL index.
- **Frontend:** a vanilla JS single-page app with a hash router.
  - Fonts: Newsreader (serif headings) and Inter, plus Noto Devanagari for Hindi.
  - The SVG artwork is hand-built.
- **Security:**
  - Passwords are hashed with scrypt.
  - Sessions use HttpOnly, SameSite cookies.
  - Changes are accepted only as JSON requests, which guards against CSRF.
  - Logins are rate-limited.
  - The database password lives only in environment variables, never in the code.
  - Uploads are checked by their file signature, not just by extension.
  - All output is HTML-escaped.
  - Businesses and posts go through admin moderation.
