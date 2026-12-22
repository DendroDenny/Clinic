from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect, render
from django.db.models import ProtectedError
from django.views.decorators.http import require_http_methods
from rest_framework import serializers, viewsets

from .models import (
    Appointment,
    Doctor,
    Medicine,
    Patient,
    Treatment,
    TreatmentMedicine,
)
from .forms import ClinicSignupForm
from .serializers import (
    AppointmentSerializer,
    DoctorSerializer,
    MedicineSerializer,
    PatientSerializer,
    TreatmentMedicineSerializer,
    TreatmentSerializer,
)


@login_required
def clinic_home(request):
    return render(request, "clinic/app.html")


@require_http_methods(["GET", "POST"])
def clinic_signup(request):
    if request.user.is_authenticated:
        return redirect("home")
    form = ClinicSignupForm(
        request.POST if request.method == "POST" else None
    )
    if request.method == "POST" and form.is_valid():
        user = form.save()
        login(request, user)
        return redirect("home")
    return render(request, "clinic/auth.html", {"form": form, "mode": "signup"})


class ProtectedDeleteMixin:
    def perform_destroy(self, instance):
        try:
            instance.delete()
        except ProtectedError as exc:
            raise serializers.ValidationError(
                {"detail": "This record is referenced by clinic history and cannot be deleted."}
            ) from exc


class PatientViewSet(ProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Patient.objects.all()
    serializer_class = PatientSerializer


class DoctorViewSet(ProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Doctor.objects.all()
    serializer_class = DoctorSerializer


class MedicineViewSet(ProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Medicine.objects.all()
    serializer_class = MedicineSerializer


class AppointmentViewSet(ProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Appointment.objects.select_related(
        "patient", "doctor", "treatment"
    ).prefetch_related("treatment__medicine_lines__medicine")
    serializer_class = AppointmentSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        for field in ("patient_id", "doctor_id"):
            value = self.request.query_params.get(field)
            if value is not None:
                try:
                    value = int(value)
                    if value < 1:
                        raise ValueError
                except ValueError as exc:
                    raise serializers.ValidationError(
                        {field: "Must be a positive integer."}
                    ) from exc
                queryset = queryset.filter(**{field: value})

        status = self.request.query_params.get("status")
        if status is not None:
            valid_statuses = {choice for choice, _ in Appointment.Status.choices}
            if status not in valid_statuses:
                raise serializers.ValidationError(
                    {"status": "Use scheduled, completed, or cancelled."}
                )
            queryset = queryset.filter(status=status)
        return queryset


class TreatmentViewSet(ProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Treatment.objects.select_related("appointment").prefetch_related(
        "medicine_lines__medicine"
    )
    serializer_class = TreatmentSerializer


class TreatmentMedicineViewSet(ProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = TreatmentMedicine.objects.select_related("treatment", "medicine")
    serializer_class = TreatmentMedicineSerializer
