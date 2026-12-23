import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = 'Terjadi kendala tak terduga saat memuat data.';
    if (error.message.includes('permission-denied') || error.message.includes('Missing or insufficient permissions')) {
      readable = 'Akses data ditolak. Pastikan Anda masuk dengan akun Google yang benar.';
    } else if (error.message.includes('Quota exceeded')) {
      readable = 'Kuota harian database tercapai. Silakan coba kembali setelah kuota diperbarui.';
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E0E6E3] rounded-xl p-8 text-center">
            <h1 className="text-xl font-semibold text-[#111C18] mb-2">
              Halaman mengalami kendala
            </h1>
            <p className="text-sm text-[#52635B] mb-6 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors whitespace-nowrap"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
