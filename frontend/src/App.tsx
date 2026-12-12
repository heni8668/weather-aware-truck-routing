import { Route, Routes } from "react-router-dom";
import PlannerPage from "./pages/PlannerPage";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PlannerPage />} />
      <Route path="/trips/:tripId" element={<PlannerPage />} />
      <Route path="*" element={<PlannerPage />} />
    </Routes>
  );
}
