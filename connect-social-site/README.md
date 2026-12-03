# Connect — social text-chat website

A responsive starter website with only the requested core features:

- Email/password registration and login
- Member profiles (display name, unique username, short bio, optional public photo URL)
- Search for other members
- Private one-to-one conversations with shared conversation IDs and live message updates
- Create groups that other members can join later
- Discover the latest groups and join them later

The app uses Supabase for authentication, the database, and realtime updates. The browser app does not include a service-role key. Any signed-in member can start a private conversation with another member; Row Level Security limits each member to messages they sent or received. Group joins are validated by a database function, and members can edit only their own profile.

## 1. Create the backend

1. Create a project at [Supabase](https://supabase.com/).
2. Open the project's **SQL Editor**, create a new query, paste the contents of `schema.sql`, and run it.
   When applying later database changes, run the updated schema again; it refreshes PostgREST's schema cache.
3. In Supabase, open **Project Settings → API** (or **Data API / API Keys**, depending on the dashboard layout) and copy the Project URL and anon/public key.
4. Open `config.js` and replace the two placeholder values:

   ```js
   export const SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
   export const SUPABASE_ANON_KEY = 'YOUR_ANON_PUBLIC_KEY';
   ```

   Never use the `service_role` key in the website.

## 2. Run the website locally

Because the app uses JavaScript modules, open it through a local web server rather than double-clicking `index.html`.

With Python installed, open a terminal in this folder and run:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## 3. Configure email confirmation

In Supabase **Authentication → URL Configuration**, add your local URL (`http://localhost:8000`) to the allowed redirect URLs. Configure your desired email-confirmation behavior under **Authentication → Providers → Email**. For a public launch, set up a real email provider and your production site URL.

## 4. Publish

This is a static frontend and can be hosted on a static web host such as Netlify, Vercel, or Cloudflare Pages. Upload the contents of this folder, set the production URL in Supabase's allowed redirect URLs, and test registration, login, profile editing, and two-account messaging before sharing it publicly.

## Notes before a public launch

- Add a privacy policy, terms of use, account deletion, and a way to report/block abusive users.
- Consider rate limits and spam controls for account creation and messaging.
- Public profile discovery is enabled for signed-in users. Keep private information out of the profile fields.
- `avatar_url` expects a publicly accessible image URL. It does not upload images; image upload/storage can be added later.
- Group chats are discoverable to signed-in members in the **Latest groups** tab; members can create a group without inviting anyone and others can join later.
- Calls, public posts, and social feeds are not included.
