import {
  Archive,
  BadgeCheck,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleX,
  ClipboardList,
  Clock3,
  FileCheck,
  FileSearch,
  FileWarning,
  Package,
  PackageCheck,
  PackageX,
  TimerOff,
  Truck,
  UserCheck,
  UserMinus,
  UserX,
} from "lucide-react";

const icons = {
  pending: Clock3,
  confirmed: CircleCheck,
  completed: CheckCheck,
  processing: Package,
  ready_for_pickup: PackageCheck,
  ready_for_delivery: Truck,
  out_for_delivery: Truck,
  cancelled: CircleX,
  closed: Archive,
  no_show: UserX,
  manual_review: ClipboardList,
  paid: BadgeCheck,
  failed: CircleAlert,
  expired: TimerOff,
  verified: FileCheck,
  released: FileCheck,
  pending_review: FileSearch,
  rejected: FileWarning,
  available: CircleCheck,
  low: CircleAlert,
  out: PackageX,
  active: UserCheck,
  inactive: UserMinus,
};

export default function StatusIcon({ status, size = "1em" }) {
  const Icon = Object.hasOwn(icons, status) ? icons[status] : CircleHelp;
  return <Icon className="acebedo-status-icon-inline" size={size} strokeWidth={2} aria-hidden="true" focusable="false" />;
}
