from django.db import models
from django.db.models.functions import Lower


class Patient(models.Model):
    name = models.CharField(max_length=100)
    date_of_birth = models.DateField()
    phone = models.CharField(max_length=30)

    class Meta:
        ordering = ["name", "id"]

    def __str__(self):
        return self.name


class Doctor(models.Model):
    name = models.CharField(max_length=100)
    specialty = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name", "id"]

    def __str__(self):
        return self.name


class Appointment(models.Model):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled", "Scheduled"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    patient = models.ForeignKey(
        Patient, on_delete=models.PROTECT, related_name="appointments"
    )
    doctor = models.ForeignKey(
        Doctor, on_delete=models.PROTECT, related_name="appointments"
    )
    appointment_at = models.DateTimeField()
    reason = models.CharField(max_length=300)
    status = models.CharField(
        max_length=10, choices=Status.choices, default=Status.SCHEDULED
    )

    class Meta:
        ordering = ["appointment_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["doctor", "appointment_at"],
                condition=models.Q(status="scheduled"),
                name="unique_scheduled_doctor_slot",
            )
        ]

    def __str__(self):
        return f"{self.patient} - {self.appointment_at:%Y-%m-%d %H:%M}"


class Treatment(models.Model):
    appointment = models.OneToOneField(
        Appointment, on_delete=models.PROTECT, related_name="treatment"
    )
    assessment = models.TextField()
    notes = models.TextField()

    def __str__(self):
        return f"Treatment for appointment {self.appointment_id}"


class Medicine(models.Model):
    name = models.CharField(max_length=100)
    description = models.CharField(max_length=300, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="unique_medicine_name_case_insensitive",
            )
        ]

    def __str__(self):
        return self.name


class TreatmentMedicine(models.Model):
    treatment = models.ForeignKey(
        Treatment, on_delete=models.PROTECT, related_name="medicine_lines"
    )
    medicine = models.ForeignKey(
        Medicine, on_delete=models.PROTECT, related_name="treatment_lines"
    )
    instructions = models.CharField(max_length=500)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["treatment", "medicine"],
                name="unique_medicine_per_treatment",
            )
        ]

    def __str__(self):
        return f"{self.medicine} for treatment {self.treatment_id}"
