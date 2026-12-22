from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Appointment, Doctor, Medicine, Patient


class ClinicFlowApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="clinic-test",
            password="ClinicTestPass!2468",
        )
        self.client.force_login(self.user)
        self.patient = Patient.objects.create(
            name="Alice Demo",
            date_of_birth="1990-01-01",
            phone="+10000000000",
        )
        self.doctor = Doctor.objects.create(name="Dr. Demo", specialty="General")
        self.appointment_data = {
            "patient_id": self.patient.pk,
            "doctor_id": self.doctor.pk,
            "appointment_at": (timezone.now() + timedelta(days=1)).isoformat(),
            "reason": "Checkup",
        }

    def test_site_root_renders_quiet_hours_dashboard_for_signed_in_users(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Quiet Hours")
        self.assertContains(response, "clinic/img/quiet-hours-logo.png")

    def test_dashboard_and_api_require_authentication(self):
        self.client.logout()
        response = self.client.get("/")
        self.assertRedirects(response, "/accounts/login/?next=/")
        api_response = self.client.get(reverse("patient-list"))
        self.assertEqual(api_response.status_code, 403)

    def test_login_authenticates_an_existing_user(self):
        self.client.logout()
        response = self.client.get(reverse("login"))
        self.assertEqual(response.status_code, 200)
        response = self.client.post(
            reverse("login"),
            {"username": "clinic-test", "password": "ClinicTestPass!2468"},
        )
        self.assertRedirects(response, "/")
        self.assertEqual(self.client.get("/").status_code, 200)

    def test_signup_creates_regular_authenticated_account(self):
        self.client.logout()
        response = self.client.post(
            reverse("signup"),
            {
                "username": "new-clinic-user",
                "password1": "ClinicPass!2468",
                "password2": "ClinicPass!2468",
            },
        )
        self.assertRedirects(response, "/")
        new_user = get_user_model().objects.get(username="new-clinic-user")
        self.assertFalse(new_user.is_staff)
        self.assertFalse(new_user.is_superuser)
        self.assertEqual(self.client.get("/").status_code, 200)

    def test_booking_rejects_past_dates_and_exact_scheduled_conflicts(self):
        url = reverse("appointment-list")
        past_booking = {
            **self.appointment_data,
            "appointment_at": (timezone.now() - timedelta(minutes=1)).isoformat(),
        }
        self.assertEqual(self.client.post(url, past_booking).status_code, 400)

        self.assertEqual(self.client.post(url, self.appointment_data).status_code, 201)
        self.assertEqual(self.client.post(url, self.appointment_data).status_code, 400)

    def test_medicine_names_are_unique_without_case_sensitivity(self):
        url = reverse("medicine-list")
        self.assertEqual(
            self.client.post(url, {"name": "Example Medicine"}).status_code, 201
        )
        response = self.client.post(url, {"name": "example medicine"})
        self.assertEqual(response.status_code, 400)

    def test_visit_can_only_complete_after_treatment_is_created(self):
        appointment = Appointment.objects.create(
            patient=self.patient,
            doctor=self.doctor,
            appointment_at=timezone.now() + timedelta(days=1),
            reason="Checkup",
        )
        url = reverse("appointment-detail", args=[appointment.pk])

        response = self.client.patch(url, {"status": Appointment.Status.COMPLETED})
        self.assertEqual(response.status_code, 400)

        self.client.post(
            reverse("treatment-list"),
            {
                "appointment_id": appointment.pk,
                "assessment": "Stable",
                "notes": "Follow up if needed.",
            },
        )
        response = self.client.patch(url, {"status": Appointment.Status.COMPLETED})
        self.assertEqual(response.status_code, 200)

    def test_cancelled_visits_reject_treatment_and_inactive_medicines_are_not_prescribed(self):
        appointment = Appointment.objects.create(
            patient=self.patient,
            doctor=self.doctor,
            appointment_at=timezone.now() + timedelta(days=1),
            reason="Checkup",
            status=Appointment.Status.CANCELLED,
        )
        treatment_response = self.client.post(
            reverse("treatment-list"),
            {
                "appointment_id": appointment.pk,
                "assessment": "Assessment",
                "notes": "Notes",
            },
        )
        self.assertEqual(treatment_response.status_code, 400)
        status_response = self.client.patch(
            reverse("appointment-detail", args=[appointment.pk]),
            {"status": Appointment.Status.SCHEDULED},
        )
        self.assertEqual(status_response.status_code, 400)

        medicine = Medicine.objects.create(name="Inactive example", is_active=False)
        scheduled = Appointment.objects.create(
            patient=self.patient,
            doctor=self.doctor,
            appointment_at=timezone.now() + timedelta(days=2),
            reason="Second checkup",
        )
        treatment_response = self.client.post(
            reverse("treatment-list"),
            {
                "appointment_id": scheduled.pk,
                "assessment": "Assessment",
                "notes": "Notes",
            },
        )
        self.assertEqual(treatment_response.status_code, 201)
        prescription_response = self.client.post(
            reverse("treatmentmedicine-list"),
            {
                "treatment_id": treatment_response.data["id"],
                "medicine_id": medicine.pk,
                "instructions": "As directed",
            },
        )
        self.assertEqual(prescription_response.status_code, 400)

    def test_appointment_list_filters_patient_and_status(self):
        Appointment.objects.create(
            patient=self.patient,
            doctor=self.doctor,
            appointment_at=timezone.now() + timedelta(days=1),
            reason="Checkup",
        )
        response = self.client.get(
            reverse("appointment-list"),
            {"patient_id": self.patient.pk, "status": Appointment.Status.SCHEDULED},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
