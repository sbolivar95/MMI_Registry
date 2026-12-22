import { Capacitor } from "@capacitor/core";
import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AdminHome } from "./admin/AdminHome";
import { AttentionPage } from "./admin/AttentionPage";
import { EventsPage } from "./admin/EventsPage";
import { LoginPage } from "./admin/LoginPage";
import { PatientFilePage } from "./admin/PatientFilePage";
import { PermissionsPage } from "./admin/PermissionsPage";
import { StaffRegisterPage } from "./admin/StaffRegisterPage";
import { ChangeDayPage } from "./patient/ChangeDayPage";
import { ConfirmPage } from "./patient/ConfirmPage";
import { LookupPage } from "./patient/LookupPage";
import { RegistrationPage } from "./patient/RegistrationPage";
import { RegisterPage } from "./patient/RegisterPage";
import { StartPage } from "./patient/StartPage";

export function App() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (Capacitor.isNativePlatform() && !location.pathname.startsWith("/admin")) {
      navigate("/admin", { replace: true });
    }
  }, [location.pathname, navigate]);

  return (
    <Routes>
      <Route path="/" element={<StartPage />} />
      <Route path="/registro" element={<RegisterPage />} />
      <Route path="/confirmacion" element={<ConfirmPage />} />
      <Route path="/consultar" element={<LookupPage />} />
      <Route path="/mi-registro" element={<RegistrationPage />} />
      <Route path="/cambiar" element={<ChangeDayPage />} />
      <Route path="/admin/entrar" element={<LoginPage />} />
      <Route path="/admin" element={<AdminHome />} />
      <Route path="/admin/registrar" element={<StaffRegisterPage />} />
      <Route path="/admin/dias" element={<Navigate to="/admin/eventos" replace />} />
      <Route path="/admin/eventos" element={<EventsPage />} />
      <Route path="/admin/eventos/:eventId" element={<EventsPage />} />
      <Route path="/admin/paciente/:id" element={<PatientFilePage />} />
      <Route path="/admin/permisos" element={<PermissionsPage />} />
      <Route path="/admin/pendientes" element={<AttentionPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
