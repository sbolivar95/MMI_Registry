import { Link } from "react-router-dom";
import { PatientLayout } from "./PatientLayout";

export function StartPage() {
  return (
    <PatientLayout
      brandSize="start"
      title="Registro para su día en el hospital"
      next="Elija una opción. El siguiente paso se lo explicamos en la pantalla."
    >
      <div className="stack">
        <Link className="primary choice" to="/registro">
          Crear un registro
        </Link>
        <Link className="secondary choice" to="/consultar">
          Ya me registré
        </Link>
      </div>
    </PatientLayout>
  );
}
