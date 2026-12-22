import { SelectField, type SelectOption } from '@/shared/ui';
import { useSession, type Role } from '../SessionProvider';

const roles: readonly SelectOption<Role>[] = [
  { id: 'reviewer', label: '承認担当者 · 承認可能' },
  { id: 'viewer', label: '閲覧者 · 閲覧のみ' },
];

export function RoleSelect() {
  const { role, setRole } = useSession();
  return <SelectField label="デモの権限" value={role} options={roles} onChange={setRole} />;
}
