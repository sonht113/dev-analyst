/** Two unrelated forms. The first uses Ant Design wrappers and yup, the second native controls. */
export const formSources = {
  'shared/fields.tsx': `import { DatePicker, Input, InputNumber, Modal, Select, type ModalProps } from 'antd';
import type { ReactNode } from 'react';

type Base = { label?: ReactNode; error?: string | undefined; children?: ReactNode };
export function Label({ label }: { label: ReactNode }) {
  return <div><span>{label}</span><span>*</span></div>;
}
function Row({ label, error, children }: Base) {
  return <div>{label && <Label label={label} />}{children}{error && <p>{error}</p>}</div>;
}
type TextProps = Base & { value: string; onChange: (value: string) => void; placeholder?: string; maxLength?: number };
export const TextField = ({ label, error, onChange, ...rest }: TextProps) => (
  <Row label={label} error={error}>
    <Input.TextArea autoSize {...rest} onChange={(event) => onChange(event.target.value)} />
  </Row>
);
type ListProps = Base & { value: string | undefined; onChange: (value: string) => void; options: { label: string; value: string }[] };
export const ListField = ({ label, error, ...rest }: ListProps) => (
  <Row label={label} error={error}><Select {...rest} style={{ width: 200 }} /></Row>
);
type NumberProps = Base & { value: number | null; onChange: (value: number | null) => void; min?: number };
export const NumberField = ({ label, error, ...rest }: NumberProps) => (
  <Row label={label} error={error}><InputNumber {...rest} /></Row>
);
type DayProps = Base & { value: string; onChange: (value: string) => void };
export const DayField = ({ label, error, onChange }: DayProps) => (
  <Row label={label} error={error}>
    <DatePicker format="YYYY/MM/DD" onChange={(_, text) => onChange(typeof text === 'string' ? text : '')} />
  </Row>
);
export const Dialog = ({ okText = 'Apply', children, ...rest }: ModalProps & { okText?: string }) => (
  <Modal okText={okText} {...rest}>{children}</Modal>
);
`,
  'orders/[id]/RefundModal.tsx': `import { yupResolver } from '@hookform/resolvers/yup';
import { Checkbox, Radio } from 'antd';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import * as yup from 'yup';
import { DayField, Dialog, Label, ListField, NumberField, TextField } from '../../shared/fields';

enum Reason { Damaged = 'damaged', Other = 'other' }
const names: Record<Reason, string> = { [Reason.Damaged]: 'Damaged goods', [Reason.Other]: 'Another reason' };
const reasons = Object.values(Reason).map((value) => ({ value, label: names[value] }));
const noteLimit = 200;

const schema = yup.object({
  reason: yup.string().required('Choose a reason.'),
  detail: yup
    .string()
    .trim()
    .max(noteLimit, \`Use at most \${noteLimit} characters.\`)
    .when('reason', {
      is: Reason.Other,
      then: (rule) => rule.required('Describe the other reason.'),
    }),
  amount: yup.number().nullable().required('Enter an amount.').integer('Use whole numbers.').min(1, 'Refund at least 1.'),
  day: yup.string().required('Choose a day.'),
  method: yup.string().required(),
  notify: yup.boolean().required(),
});
type Values = { reason: string; detail: string; amount: number | null; day: string; method: string; notify: boolean };
const initial = (): Values => ({ reason: '', detail: '', amount: null, day: '', method: 'card', notify: true });

type Props = {
  open: boolean;
  orderId: string;
  loading?: boolean;
  onConfirm: (orderId: string, values: Values, done: () => void) => void;
  onCancel: () => void;
};
const RefundModal = ({ open, orderId, loading = false, onConfirm, onCancel }: Props) => {
  const { control, handleSubmit, reset } = useForm<Values>({ defaultValues: initial(), resolver: yupResolver(schema) as never });
  useEffect(() => {
    if (open) reset(initial());
  }, [open, reset]);
  const submit = handleSubmit((values) => onConfirm(orderId, values, () => reset(initial())));
  return (
    <Dialog open={open} title="Refund" okText="Send refund" confirmLoading={loading} onOk={submit} onCancel={onCancel}>
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <ListField label="Reason" value={field.value || undefined} options={reasons} onChange={field.onChange} error={fieldState.error?.message} />
        )}
      />
      <Controller
        name="detail"
        control={control}
        render={({ field, fieldState }) => (
          <TextField label="Detail" value={field.value} onChange={field.onChange} maxLength={noteLimit} error={fieldState.error?.message} />
        )}
      />
      <Controller
        name="amount"
        control={control}
        render={({ field, fieldState }) => (
          <NumberField label="Amount" value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
        )}
      />
      <Controller
        name="day"
        control={control}
        render={({ field, fieldState }) => (
          <DayField label="Pay on" value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
        )}
      />
      <Controller
        name="method"
        control={control}
        render={({ field }) => (
          <div>
            <Label label="Method" />
            <Radio.Group value={field.value} onChange={(event) => field.onChange(event.target.value)}>
              <Radio value="card">Card</Radio>
              <Radio value="cash">Cash</Radio>
            </Radio.Group>
          </div>
        )}
      />
      <Controller
        name="notify"
        control={control}
        render={({ field }) => (
          <Checkbox checked={field.value} onChange={(event) => field.onChange(event.target.checked)}>
            Notify the customer
          </Checkbox>
        )}
      />
    </Dialog>
  );
};
export default RefundModal;
`,
  'notes/NoteForm.tsx': `import { Controller, useForm } from 'react-hook-form';

interface NoteFormProps {
  title: string;
  submitText?: string;
  onSave(note: string, urgent: boolean): void;
}
export function NoteForm({ title, submitText = 'Save note', onSave }: NoteFormProps) {
  const form = useForm({ defaultValues: { note: '', kind: 'internal', urgent: false } });
  const { errors } = form.formState;
  return (
    <form onSubmit={form.handleSubmit((values) => onSave(values.kind + ': ' + values.note.trim(), values.urgent))}>
      <h2>{title}</h2>
      <Controller
        name="note"
        control={form.control}
        rules={{ required: 'Write a note.', pattern: { value: /^[A-Z]/, message: 'Start with a capital letter.' } }}
        render={({ field }) => (
          <p>
            <label htmlFor="note">Note</label>
            <input id="note" {...field} />
            {errors.note?.message && <em>{errors.note.message}</em>}
          </p>
        )}
      />
      <Controller
        name="kind"
        control={form.control}
        render={({ field }) => (
          <label>
            Kind
            <select value={field.value} onChange={field.onChange}>
              <option value="internal">Internal</option>
              <option value="shared">Shared</option>
            </select>
          </label>
        )}
      />
      <Controller
        name="urgent"
        control={form.control}
        render={({ field }) => (
          <label>
            <input type="checkbox" checked={field.value} onChange={field.onChange} />
            Urgent
          </label>
        )}
      />
      <button type="submit">{submitText}</button>
    </form>
  );
}
`,
} as const;
