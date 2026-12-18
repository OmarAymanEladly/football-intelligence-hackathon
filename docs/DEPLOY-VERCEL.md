# Put Tacticly online with Vercel

The app becomes two Vercel projects from this one repository, plus a Postgres database from Neon.

| Part | Root folder | Visitors open it? |
| --- | --- | --- |
| API | `app/backend` | No, only the website calls it |
| Website | `app/frontend` | Yes |

**Before you start**

- Check with the organisers that the player photos and club logos may be shown publicly.
- Load only synthetic data. Anyone can read everything the API returns.
- Vercel needs access to this repository, so it is easiest if the repository's owner does step 1.

## 1. Create the API project

1. In Vercel, choose **Add New > Project** and import this repository.
2. Name it, for example, `tacticly-api`.
3. Set **Root Directory** to `app/backend`. The framework should show as FastAPI.
4. Deploy. `/api/health` will fail until step 3 is done.

## 2. Add the database

1. Open the API project, then **Storage > Create Database > Neon**.
2. Choose the region closest to your visitors, and connect the database to the API project.
3. In **Settings > Environment Variables**, check that these two exist:
   - `DATABASE_URL`, which the API uses
   - `DATABASE_URL_UNPOOLED`, which you use for the next step
4. In **Settings > Functions**, choose the region nearest to the database. Every request travels between the two.

## 3. Create the tables and load the data

Run this from your computer, after the Python setup in the [README](../README.md#work-on-it). Builds never do this, so a
preview deployment cannot change the live data.

```powershell
cd app\backend
$env:DATABASE_URL = "paste the value of DATABASE_URL_UNPOOLED here"
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m tacticly_api.import_dataset data/demo-dataset.json
```

Then **close this terminal**. While it is open, its commands change the live database.

Do not save the address in a file that could be committed.

Redeploy the API project (**Deployments > ... > Redeploy**) so that it picks up the variables from step 2.
Open `https://<your API>/api/health`. It should show `"status":"ok"` and a checksum.

## 4. Create the website project

1. Import the same repository a second time, for example as `tacticly`.
2. Set **Root Directory** to `app/frontend`. The framework should show as Vite.
3. Add an environment variable for Production and Preview:
   `VITE_API_BASE_URL` = `https://<your API>`, without a slash at the end.
4. Deploy.

The address is built into the website, so redeploy the website whenever you change it.

## 5. Check the live site

1. Open the website in a private window. The notice at the top says **DEMO MODE** and does **not** say "Backup data".
2. Open a player and a club. The photo and the logo appear.
3. Run these two commands. Use `curl.exe` in PowerShell, or `curl` elsewhere.

   ```powershell
   curl.exe -s -D - -o NUL https://<your API>/api/dataset
   curl.exe -s -D - -o NUL "https://<your website>/media/clubs/Al%20Ahly.webp"
   ```

   Both should start with status 200. Run the first one twice: the second time, `x-vercel-cache` should be `HIT`.

## When something is wrong

| What you see | Likely cause |
| --- | --- |
| The notice says "Backup data" | The website cannot use the API. Open `/api/health` on the API address. |
| `/api/health` works but "Backup data" stays | `VITE_API_BASE_URL` is missing or wrong, or the website was not redeployed after adding it. |
| "No dataset has been loaded yet" | Step 3 was skipped, or it ran against another database. |
| "The database is not available" | Check that the database is connected to the API project, then redeploy it. |
| "The database could not answer" | The tables do not exist yet. Run `alembic upgrade head` as in step 3. |
| The API address asks you to log in | Turn off **Settings > Deployment Protection** for the API project, or use its production address. |

## Updating and undoing

- **New code:** every push to `main` deploys both projects.
- **New data:** repeat step 3 with the new file. Visitors can see the old data for about five minutes, because Vercel keeps a
  copy of each answer. Redeploy the API to switch at once.
- **Undo code:** open the project's **Deployments**, choose the last good one, then **Instant Rollback**.
- **Undo data:** load the previous file again. Keep the files you load.
- **Size limit:** Vercel refuses answers over 4.5 MB. The demo dataset is about 1 MB, and a backend test checks the limit.
  If the official data is larger, move the resampled scores to their own address first.
