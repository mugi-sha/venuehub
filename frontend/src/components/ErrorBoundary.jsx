import { Component } from 'react';
import './ErrorBoundary.css';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('WeBook UI error boundary caught an error:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary">
          <div className="error-boundary-card glass-card">
            <div className="error-boundary-code">500</div>
            <h1>Something went wrong</h1>
            <p>
              An unexpected interface error occurred. Your data is safe — try reloading the page or
              heading back to the home screen.
            </p>
            {this.state.error?.message && (
              <pre className="error-boundary-detail">{this.state.error.message}</pre>
            )}
            <div className="error-boundary-actions">
              <button type="button" className="btn btn-primary" onClick={this.handleReload}>
                Reload Page
              </button>
              <a href="/" className="btn btn-secondary">
                Back to Home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
