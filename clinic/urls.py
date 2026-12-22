from rest_framework.routers import DefaultRouter

from .views import (
    AppointmentViewSet,
    DoctorViewSet,
    MedicineViewSet,
    PatientViewSet,
    TreatmentMedicineViewSet,
    TreatmentViewSet,
)

router = DefaultRouter()
router.register("patients", PatientViewSet)
router.register("doctors", DoctorViewSet)
router.register("medicines", MedicineViewSet)
router.register("appointments", AppointmentViewSet)
router.register("treatments", TreatmentViewSet)
router.register("treatment-medicines", TreatmentMedicineViewSet)

urlpatterns = router.urls
