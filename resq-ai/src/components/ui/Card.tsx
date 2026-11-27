import type { ReactNode, CSSProperties } from 'react';
import '../../styles/components.css';

interface CardProps {
  title?:    string;
  headerAction?: ReactNode;
  children:  ReactNode;
  style?:    CSSProperties;
  bodyStyle?: CSSProperties;
  noPadding?: boolean;
}

export default function Card({ title, headerAction, children, style, bodyStyle, noPadding }: CardProps) {
  return (
    <div className="card" style={style}>
      {title && (
        <div className="card-header">
          <span className="card-title">{title}</span>
          {headerAction}
        </div>
      )}
      <div className={noPadding ? '' : 'card-body'} style={bodyStyle}>
        {children}
      </div>
    </div>
  );
}
