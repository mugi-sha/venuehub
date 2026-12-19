import './PageLoader.css';

const PageLoader = ({ label = 'Loading page…' }) => {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <div className="page-loader-ring" aria-hidden="true" />
      <span className="page-loader-label">{label}</span>
    </div>
  );
};

export default PageLoader;
