import React from 'react';
import { ErrorState } from './ErrorState';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected rendering error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 32 }}>
          <ErrorState
            title="Application Error"
            message={this.state.message}
            onRetry={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

