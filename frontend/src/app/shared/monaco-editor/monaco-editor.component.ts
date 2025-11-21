import { Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import loader from '@monaco-editor/loader';

@Component({
  selector: 'app-monaco-editor',
  standalone: true,
  imports: [CommonModule],
  template: '<div #editorContainer class="monaco-editor-container"></div>',
  styles: [`
    .monaco-editor-container {
      width: 100%;
      height: 100%;
      min-height: 400px;
    }
  `]
})
export class MonacoEditorComponent implements OnInit, OnDestroy {
  @ViewChild('editorContainer', { static: true }) editorContainer!: ElementRef<HTMLDivElement>;
  @Input() code!: ReturnType<typeof signal<string>>;
  @Input() language = 'java';
  @Input() readOnly = false;
  @Output() codeChange = new EventEmitter<string>();

  private editor: any;
  private codeEffect = effect(() => {
    if (this.editor && this.code) {
      const currentValue = this.editor.getValue();
      const newValue = this.code();
      if (currentValue !== newValue) {
        this.editor.setValue(newValue);
      }
    }
  });

  async ngOnInit() {
    const monaco = await loader.init();
    const initialValue = this.code ? this.code() : '';
    
    this.editor = monaco.editor.create(this.editorContainer.nativeElement, {
      value: initialValue,
      language: this.language,
      theme: 'vs-dark',
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      fontSize: 14,
      lineNumbers: 'on',
      readOnly: this.readOnly,
      wordWrap: 'on'
    });

    this.editor.onDidChangeModelContent(() => {
      const value = this.editor.getValue();
      if (this.code) {
        this.code.set(value);
      }
      this.codeChange.emit(value);
    });
  }

  ngOnDestroy() {
    if (this.editor) {
      this.editor.dispose();
    }
  }

  getValue(): string {
    return this.editor ? this.editor.getValue() : '';
  }

  setValue(value: string) {
    if (this.editor) {
      this.editor.setValue(value);
    }
  }
}

