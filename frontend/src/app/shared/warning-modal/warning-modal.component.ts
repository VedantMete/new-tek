import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-warning-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="modal-overlay" (click)="onClose()">
      <div class="modal-content" (click)="$event.stopPropagation()">
        <div class="modal-header">
          <h3>⚠️ Proctoring Warning</h3>
          <button class="close-btn" (click)="onClose()">×</button>
        </div>
        <div class="modal-body">
          <p class="warning-message">{{ message }}</p>
          <p class="warning-detail">This incident has been logged and will be reviewed by administrators.</p>
        </div>
        <div class="modal-footer">
          <button class="acknowledge-btn" (click)="onAcknowledge()">I Understand</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .modal-overlay {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.85);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
      animation: fadeIn 0.2s;
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .modal-content {
      background: #1a1f2e;
      border: 2px solid #f87171;
      border-radius: 1rem;
      padding: 0;
      max-width: 500px;
      width: 90%;
      box-shadow: 0 20px 60px rgba(248, 113, 113, 0.3);
      animation: slideUp 0.3s;
    }

    @keyframes slideUp {
      from {
        transform: translateY(20px);
        opacity: 0;
      }
      to {
        transform: translateY(0);
        opacity: 1;
      }
    }

    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1.5rem;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }

    .modal-header h3 {
      margin: 0;
      color: #f87171;
      font-size: 1.3rem;
    }

    .close-btn {
      background: transparent;
      border: none;
      color: #fff;
      font-size: 2rem;
      cursor: pointer;
      line-height: 1;
      padding: 0;
      width: 2rem;
      height: 2rem;
    }

    .modal-body {
      padding: 1.5rem;
    }

    .warning-message {
      font-size: 1.1rem;
      color: #fff;
      margin: 0 0 1rem 0;
      font-weight: 500;
    }

    .warning-detail {
      color: rgba(255, 255, 255, 0.7);
      font-size: 0.9rem;
      margin: 0;
    }

    .modal-footer {
      padding: 1rem 1.5rem;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      display: flex;
      justify-content: flex-end;
    }

    .acknowledge-btn {
      background: linear-gradient(90deg, #f87171, #ef4444);
      color: white;
      border: none;
      padding: 0.7rem 1.5rem;
      border-radius: 0.5rem;
      cursor: pointer;
      font-weight: 600;
      font-size: 1rem;
    }

    .acknowledge-btn:hover {
      opacity: 0.9;
    }
  `]
})
export class WarningModalComponent {
  @Input() message = '';
  @Output() acknowledged = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  onAcknowledge() {
    this.acknowledged.emit();
    this.closed.emit();
  }

  onClose() {
    this.closed.emit();
  }
}

