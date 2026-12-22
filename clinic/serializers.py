from django.utils import timezone
from rest_framework import serializers

from .models import (
    Appointment,
    Doctor,
    Medicine,
    Patient,
    Treatment,
    TreatmentMedicine,
)


class PatientSerializer(serializers.ModelSerializer):
    class Meta:
        model = Patient
        fields = ["id", "name", "date_of_birth", "phone"]

    def validate_date_of_birth(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("Date of birth cannot be in the future.")
        return value


class DoctorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Doctor
        fields = ["id", "name", "specialty", "is_active"]


class MedicineSerializer(serializers.ModelSerializer):
    class Meta:
        model = Medicine
        fields = ["id", "name", "description", "is_active"]

    def validate_name(self, value):
        matches = Medicine.objects.filter(name__iexact=value)
        if self.instance:
            matches = matches.exclude(pk=self.instance.pk)
        if matches.exists():
            raise serializers.ValidationError("A medicine with this name already exists.")
        return value


class MedicineLineSummarySerializer(serializers.ModelSerializer):
    medicine_name = serializers.CharField(source="medicine.name", read_only=True)

    class Meta:
        model = TreatmentMedicine
        fields = ["id", "medicine_id", "medicine_name", "instructions"]


class TreatmentSummarySerializer(serializers.ModelSerializer):
    medicine_lines = MedicineLineSummarySerializer(many=True, read_only=True)

    class Meta:
        model = Treatment
        fields = ["id", "assessment", "notes", "medicine_lines"]


class AppointmentSerializer(serializers.ModelSerializer):
    patient_id = serializers.PrimaryKeyRelatedField(
        source="patient", queryset=Patient.objects.all()
    )
    doctor_id = serializers.PrimaryKeyRelatedField(
        source="doctor", queryset=Doctor.objects.all()
    )
    treatment = TreatmentSummarySerializer(read_only=True)

    class Meta:
        model = Appointment
        fields = [
            "id",
            "patient_id",
            "doctor_id",
            "appointment_at",
            "reason",
            "status",
            "treatment",
        ]

    def validate(self, attrs):
        instance = self.instance
        status = attrs.get(
            "status", instance.status if instance else Appointment.Status.SCHEDULED
        )
        doctor = attrs.get("doctor", instance.doctor if instance else None)
        appointment_at = attrs.get(
            "appointment_at", instance.appointment_at if instance else None
        )

        if instance is None and status != Appointment.Status.SCHEDULED:
            raise serializers.ValidationError(
                {"status": "New appointments must be scheduled."}
            )

        if instance and instance.status != Appointment.Status.SCHEDULED:
            if status != instance.status:
                raise serializers.ValidationError(
                    {"status": "Only scheduled appointments can change status."}
                )

        if appointment_at and (
            instance is None or appointment_at != instance.appointment_at
        ) and appointment_at <= timezone.now():
            raise serializers.ValidationError(
                {"appointment_at": "Appointments must be in the future."}
            )

        if (
            doctor
            and status == Appointment.Status.SCHEDULED
            and (instance is None or doctor.pk != instance.doctor_id)
            and not doctor.is_active
        ):
            raise serializers.ValidationError(
                {"doctor_id": "Choose an active doctor for a new booking."}
            )

        if doctor and appointment_at and status == Appointment.Status.SCHEDULED:
            conflicts = Appointment.objects.filter(
                doctor=doctor,
                appointment_at=appointment_at,
                status=Appointment.Status.SCHEDULED,
            )
            if instance:
                conflicts = conflicts.exclude(pk=instance.pk)
            if conflicts.exists():
                raise serializers.ValidationError(
                    {"appointment_at": "This doctor already has a scheduled visit at that time."}
                )

        if (
            status == Appointment.Status.COMPLETED
            and instance
            and not hasattr(instance, "treatment")
        ):
            raise serializers.ValidationError(
                {"status": "A treatment record is required to complete a visit."}
            )

        return attrs


class TreatmentSerializer(serializers.ModelSerializer):
    appointment_id = serializers.PrimaryKeyRelatedField(
        source="appointment", queryset=Appointment.objects.all()
    )

    class Meta:
        model = Treatment
        fields = ["id", "appointment_id", "assessment", "notes"]

    def validate_appointment_id(self, appointment):
        if appointment.status == Appointment.Status.CANCELLED:
            raise serializers.ValidationError(
                "Cancelled appointments cannot receive treatment."
            )
        return appointment


class TreatmentMedicineSerializer(serializers.ModelSerializer):
    treatment_id = serializers.PrimaryKeyRelatedField(
        source="treatment", queryset=Treatment.objects.all()
    )
    medicine_id = serializers.PrimaryKeyRelatedField(
        source="medicine", queryset=Medicine.objects.all()
    )

    class Meta:
        model = TreatmentMedicine
        fields = ["id", "treatment_id", "medicine_id", "instructions"]

    def validate(self, attrs):
        medicine = attrs.get("medicine", self.instance.medicine if self.instance else None)
        if (
            medicine
            and (self.instance is None or medicine.pk != self.instance.medicine_id)
            and not medicine.is_active
        ):
            raise serializers.ValidationError(
                {"medicine_id": "Inactive medicines cannot be added to new prescriptions."}
            )
        return attrs
