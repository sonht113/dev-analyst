/** The inspector must not read the marked region. */
export function PrivateNote() {
  return (
    <div data-sample="private-parent">
      <span>公開テキスト</span>
      <p data-private>この領域は検査から除外されます</p>
    </div>
  );
}
