import { expect, it } from 'vitest';
import { isEditableFormWrapper } from './edit-form.js';

it('recognizes mapped React definitions and keeps a JSX wrapper distinct from a component reference', () => {
  const wrapper = '<label><input type="checkbox" checked={order.selected}/></label>';
  expect(isEditableFormWrapper(wrapper)).toBe(true);
  expect(isEditableFormWrapper(wrapper, 'component')).toBe(false);
  for (const definition of [
    'export function Row(){return ' + wrapper + '}',
    'export default function(){return ' + wrapper + '}',
    'Row = (props: Props) => ' + wrapper,
    'Row = React.memo(() => ' + wrapper + ')',
    'Row = forwardRef(function Row(props, ref){return ' + wrapper + '})',
  ]) {
    expect(isEditableFormWrapper(definition)).toBe(true);
    expect(isEditableFormWrapper(definition, 'component')).toBe(true);
  }
});

it('rejects unverified controls, private defaults and mixed component declarations', () => {
  for (const fragment of [
    '<input type="checkbox"/>',
    '<textarea value={note}></textarea>',
    '<select><option value="id">ID</option></select>',
    'function Form(){return <label><input type="password"/></label>}',
    'function Form(){return <textarea defaultValue={note}/>}',
    'function Form(){return <textarea>private</textarea>}',
    'function Form(){return <input type="number" value="42"/>}',
    'function Form(){return <input {...fields}/>}',
    'function Form(){return <input/>} const another = 1',
    'function handler(){return <input/>}',
    'Row = load(() => <input/>)',
    '<div><input/><textarea>',
    '<div><input/>{"<textarea>"}</div>',
  ]) {
    expect(isEditableFormWrapper(fragment)).toBe(false);
  }
});
