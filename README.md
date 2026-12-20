# Vignan Coding Club Attendance System

A modern, strictly light-mode full-stack **MERN** web application (MongoDB Atlas, Express.js, React + Vite + Tailwind CSS, Node.js) for managing Vignan Coding Club attendance by day and venue.

## Highlights

- **Clean Light-Mode Aesthetic:** Ice-white page background, white cards with blue-tinted borders, royal blue accents, mint **Present** and coral **Absent** status pills, paired with Plus Jakarta Sans & Inter typography.
- **JWT + bcrypt Authentication:** Secure coordinator login, protected dashboard and day routes, and automatic logout on token expiry.
- **Exact Pre-Populated Rosters (`seed.js`):** All **408 students** across the 3 attached PDF attendance sheets are ready to seed into MongoDB Atlas:
  - **Batch 1** (`II-1, II-2, II-4, II-8, II-14, II-15, II-17`) — **160 Students** | Monday & Thursday (03:00 PM - 03:45 PM)
  - **Batch 2** (`II-3, II-6, II-7, II-11, II-18`) — **85 Students** | Monday & Saturday (03:00 PM - 03:45 PM)
  - **Batch 3** (`II-5, II-9, II-10, II-12, II-13, II-16`) — **163 Students** | Thursday & Saturday (03:00 PM - 03:45 PM)
- **Full Student CRUD:** Add new members to any section (`+ Add Member`), edit Registration Numbers or fill in blank names, and remove students with confirmation modal — all persisted in MongoDB Atlas.
- **Bulk CSV / Excel Import:** Optional upload endpoint (`POST /api/batches/:batchId/import`) and UI modal to import additional students from `.csv`, `.xlsx`, or `.xls` files.
- **Day & Venue Attendance:** Dashboard cards follow the Monday, Thursday, and Saturday venue allocation. Attendance is submitted room-by-room; a submitted room is locked for that date, while remaining rooms can still be marked. The existing 408-student roster is preserved.
- **Batch-wise Student Table:** View all students with section, room, session counts, and attendance percentage.
- **Attendance Downloads:** Every Excel/PDF report contains only Reg No, Name, Batch Number, and Attendance Percentage (%), with a student-count/average summary row. Report end dates default to today and cannot be set in the future.

---

## Project Structure

```text
Vignan-Coding-Club-Attendance-System/
├── .env.example                 # Template environment variables
├── README.md
├── server/                      # Node.js + Express + Mongoose API
│   ├── .env.example
│   ├── data/
│   │   └── seedData.js          # Exact 3 batches & 408 students from PDFs
│   ├── middleware/
│   │   └── auth.js              # JWT verification middleware
│   ├── models/
│   │   ├── AttendanceRecord.js
│   │   ├── Batch.js
│   │   ├── Student.js
│   │   └── User.js
│   ├── routes/
│   │   ├── attendance.js
│   │   ├── auth.js
│   │   ├── batches.js
│   │   ├── days.js
│   │   └── students.js
│   ├── seed.js                  # Database seeding script
│   └── server.js                # Express app entrypoint
└── client/                      # React + Vite + Tailwind CSS frontend
    ├── .env.example
    ├── index.html
    ├── tailwind.config.js
    ├── vite.config.js
    └── src/
        ├── components/          # Navbar, Modal, StudentFormModal, ImportModal, etc.
        ├── context/             # AuthContext, ToastContext
        ├── pages/               # HomePage, LoginPage, DashboardPage, DayAttendancePage, AttendanceOverviewPage
        ├── services/api.js      # Axios instance with JWT interceptor
        └── utils/               # dateUtils.js, reportExportUtils.js (Excel & PDF)
```

---

## Setup & Installation

### 1. Prerequisites
- **Node.js** v18+ (LTS recommended)
- **npm** v9+
- A **MongoDB Atlas** account (free M0 cluster works great)

### 2. Create & Configure MongoDB Atlas
1. Sign in to [MongoDB Atlas](https://cloud.mongodb.com/) and create a free cluster.
2. Under **Database Access**, create a database user with **Read and write to any database** permissions and note the username and password.
3. Under **Network Access**, add your current IP address (or `0.0.0.0/0` for testing across dynamic networks).
4. Click **Connect → Drivers** and copy your connection string:
   ```text
   mongodb+srv://<username>:<password>@<cluster-url>/vignan_coding_club?retryWrites=true&w=majority
   ```
   *(Replace `<username>`, `<password>`, and `<cluster-url>` with your actual values. URL-encode special characters in the password if needed.)*

### 3. Configure Backend Environment Variables
Copy `server/.env.example` to `server/.env` and fill in your credentials:

```bash
cd server
cp .env.example .env
```

*(On Windows PowerShell: `Copy-Item .env.example .env`)*

Update `server/.env`:
```env
MONGO_URI=mongodb+srv://<username>:<password>@<cluster-url>/vignan_coding_club?retryWrites=true&w=majority
JWT_SECRET=your_long_random_secret_here
JWT_EXPIRES_IN=7d
PORT=5000
CLIENT_URL=http://localhost:5173
ADMIN_NAME=Vignan Coding Club Coordinator
ADMIN_EMAIL=coordinator@vignan.ac.in
ADMIN_PASSWORD=ChangeMe@2026
```

### 4. Install Dependencies & Seed MongoDB Atlas
```bash
cd server
npm install
npm run seed
```

Expected output:
- Admin/coordinator account created/updated from `ADMIN_EMAIL` & `ADMIN_PASSWORD`
- 3 batches seeded (`Batch 1`, `Batch 2`, `Batch 3`)
- `408` students seeded (`160` in Batch 1, `85` in Batch 2, `163` in Batch 3)

> **Tip:** `npm run seed` is safe to re-run — it preserves existing student edits. To wipe and re-seed student rosters from scratch, run `node seed.js --reset`.

### 5. Start the Backend Server
```bash
cd server
npm run dev
```
The API will run at `http://localhost:5000` (health check: `http://localhost:5000/api/health`).

### 6. Install & Start the Frontend (New Terminal)
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173` in your browser! (Vite proxies `/api` requests directly to `http://localhost:5000`.)

### 7. Log In
Click **Login** on the home page and sign in using the `ADMIN_EMAIL` and `ADMIN_PASSWORD` you configured in `server/.env`.

---

## REST API Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server & MongoDB connection health check |
| `POST` | `/api/auth/login` | Public | Authenticate coordinator & return JWT |
| `GET` | `/api/auth/me` | JWT | Verify token & return current user |
| `GET` | `/api/batches` | JWT | Summary counts, section totals & schedules for Batches 1, 2, 3 |
| `GET` | `/api/batches/:batchId/students` | JWT | Returns students grouped by section in PDF order |
| `GET` | `/api/days` | JWT | Returns Monday, Thursday, and Saturday venue allocation |
| `GET` | `/api/days/:day/students?room=301` | JWT | Returns scheduled room sections and their existing students |
| `POST` | `/api/batches/:batchId/import` | JWT | Bulk upload CSV/Excel (`multipart/form-data`, field `file`) |
| `POST` | `/api/students` | JWT | Add a new student to a section |
| `PUT` | `/api/students/:id` | JWT | Edit student `regNo`, `name`, or `section` |
| `DELETE` | `/api/students/:id` | JWT | Delete a student from MongoDB Atlas |
| `GET` | `/api/attendance/:batchId?date=YYYY-MM-DD` | JWT | Fetch saved attendance for a specific date |
| `GET` | `/api/attendance/:batchId/history` | JWT | Fetch recent saved session summaries |
| `POST` | `/api/attendance/:batchId` | JWT | Save / upsert attendance records, day & module/topic |
| `GET` | `/api/attendance/day/:day?date=YYYY-MM-DD` | JWT | Fetch a day-scoped attendance sheet |
| `POST` | `/api/attendance/day/:day` | JWT | Submit one room for a day/date; other rooms' saved attendance is preserved |
| `GET` | `/api/attendance/report?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&day=All%20Days` | JWT | Calculate student and overall attendance totals from MongoDB records |
| `GET` | `/api/attendance/batch-report?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&batchId=all%7C1%7C2%7C3` | JWT | Return batch-sorted student attendance percentages, including students with no sessions |

---

## Production Build
To create a production build of the frontend:
```bash
cd client
npm run build
npm run preview
```
Set `VITE_API_URL` in `client/.env` to your deployed backend URL (e.g., `https://api.example.com/api`) and update `CLIENT_URL` in `server/.env`.
