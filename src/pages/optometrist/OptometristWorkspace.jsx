import { BellIcon, CalendarIcon, DocumentTextIcon, EyeIcon, WidgetIcon } from "@solar-icons/react/linear";
import WorkspaceLayout from "../../components/WorkspaceLayout";
import "../../styles/OptometristWorkspace.css";

const navItems = [
  { name: "Dashboard", path: "/optometrist/dashboard", icon: WidgetIcon, group: "Workspace" },
  { name: "Appointments", path: "/optometrist/appointments", icon: CalendarIcon, group: "Eye care" },
  { name: "Vision screening", path: "/optometrist/screenings", icon: EyeIcon, group: "Clinical review" },
  { name: "Prescription review", path: "/optometrist/prescriptions", icon: DocumentTextIcon, group: "Clinical review" },
  { name: "Clinical records", path: "/optometrist/clinical-records", icon: DocumentTextIcon, group: "Clinical review" },
  { name: "Notifications", path: "/optometrist/notifications", icon: BellIcon, group: "Updates" },
];

export default function OptometristWorkspace() {
  return <WorkspaceLayout name="Optometrist" dashboardPath="/optometrist/dashboard" navItems={navItems} notificationWorkspace="optometrist" />;
}
