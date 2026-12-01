import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
}

/** 描画中の予期しないエラーを捕捉し、再読み込みボタンを表示する。 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('画面の描画に失敗しました', error, info.componentStack);
  }

  handleReload = (): void => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  override render(): ReactNode {
    if (this.state.hasError)
      return (
        <div className="card error-screen">
          <h1>エラーが発生しました</h1>
          <p>お手数ですが、ページを再読み込みしてください。</p>
          <button type="button" className="button--primary" onClick={this.handleReload}>
            再読み込み
          </button>
        </div>
      );
    return this.props.children;
  }
}
