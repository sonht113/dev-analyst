import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** A new value clears the error, for example after navigation. */
  resetKey: string;
}
interface State {
  failed: boolean;
  resetKey: string;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }
  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }
  private readonly retry = () => this.setState({ failed: false });

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="empty-state" role="alert">
        <strong>画面を表示できませんでした</strong>
        <p>もう一度表示するか、別のページへ移動してください。</p>
        <button type="button" onClick={this.retry}>
          もう一度表示
        </button>
      </div>
    );
  }
}
