# Clinic

A Clinic Workflow Project

A local learning project based on the clinic workflow and data model. Use fictional
patient records only. Login protects the dashboard and API, but role permissions
are not configured, so do not expose this project or use it with real patient data.

## Project structure

```text
config/                 Django project settings and root URLs
clinic/
  migrations/           Database schema history
  templates/clinic/     Quiet Hours dashboard page
  static/clinic/        Dashboard styles, scripts, and logo
  models.py             Patient, doctor, appointment, treatment, medicine
  serializers.py        API input validation and response shapes
  views.py              REST viewsets and appointment filters
  urls.py               /api/ routes
  tests.py              Clinic workflow API tests
manage.py
requirements.txt
```

## Run locally

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

The Quiet Hours dashboard is available at `http://127.0.0.1:8000/`. The API is
available at `http://127.0.0.1:8000/api/`; DRF's browsable API is enabled for
local exploration.

Sign in at `/accounts/login/` or create a regular account at
`/accounts/signup/`. Clinic pages and API endpoints require an authenticated
session. Signup does not grant staff or superuser privileges. The light/dark theme
toggle is available on the dashboard and account screens, and its choice persists
between pages.

## Routes

- `/api/patients/`
- `/api/doctors/`
- `/api/medicines/`
- `/api/appointments/`
- `/api/treatments/`
- `/api/treatment-medicines/`

Appointment lists support `patient_id`, `doctor_id`, and `status` filters, plus
page-number pagination. Appointments are ordered by visit time and ID.

## Workflow rules

- Appointment bookings must be in the future and use an active doctor.
- A doctor can have only one scheduled appointment at an exact date/time.
- Only scheduled appointments can transition to completed or cancelled.
- A treatment is unique per appointment; cancelled appointments cannot receive one.
- An appointment needs a treatment before it can be completed.
- Medicine names are unique regardless of letter case; inactive medicines cannot
  be added to new prescriptions.
- Foreign-key history is protected from deletion. Deactivate doctors and medicines
  instead of deleting records that are referenced.

Set `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, and `DJANGO_ALLOWED_HOSTS` through the
environment before deployment. Role-based permissions are not configured.
Signup is open to new accounts; use fictional records only.

## Check the project

```powershell
python manage.py test clinic
```
