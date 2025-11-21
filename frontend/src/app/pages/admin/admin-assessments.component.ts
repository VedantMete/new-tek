import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AssessmentService } from '../../core/services/assessment.service';
import { AssessmentDetail } from '../../core/models/assessment.model';

@Component({
  selector: 'app-admin-assessments',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './admin-assessments.component.html',
  styleUrl: './admin-assessments.component.scss'
})
export class AdminAssessmentsComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly assessmentService = inject(AssessmentService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  message?: string;
  saving = false;
  isEditMode = false;
  assessmentId?: number;

  form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(1)]],
    description: [''],
    durationMinutes: [60, [Validators.required, Validators.min(5)]],
    difficulty: ['Medium'],
    questions: this.fb.array([this.createQuestionGroup()], [Validators.required, Validators.minLength(1)])
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.isEditMode = true;
      this.assessmentId = Number(id);
      this.loadAssessment(Number(id));
    }
  }

  get questions(): FormArray<FormGroup> {
    return this.form.get('questions') as FormArray<FormGroup>;
  }

  get questionGroups(): FormGroup[] {
    return this.questions.controls as FormGroup[];
  }

  concepts(index: number): FormArray<FormGroup> {
    return this.questions.at(index).get('concepts') as FormArray<FormGroup>;
  }

  testCases(index: number): FormArray<FormGroup> {
    return this.questions.at(index).get('testCases') as FormArray<FormGroup>;
  }

  conceptGroups(index: number): FormGroup[] {
    return this.concepts(index).controls as FormGroup[];
  }

  testCaseGroups(index: number): FormGroup[] {
    const testCasesArray = this.testCases(index);
    if (!testCasesArray) {
      return [];
    }
    return testCasesArray.controls as FormGroup[];
  }

  removeTestCase(questionIndex: number, testCaseIndex: number) {
    this.testCases(questionIndex).removeAt(testCaseIndex);
  }

  removeConcept(questionIndex: number, conceptIndex: number) {
    this.concepts(questionIndex).removeAt(conceptIndex);
  }

  addQuestion() {
    this.questions.push(this.createQuestionGroup());
  }

  removeQuestion(index: number) {
    this.questions.removeAt(index);
  }

  addConcept(questionIndex: number) {
    this.concepts(questionIndex).push(
      this.fb.group({
        concept: ['Two Pointers', Validators.required],
        weightPercentage: [20, Validators.required]
      })
    );
  }

  addTestCase(questionIndex: number) {
    const testCasesArray = this.testCases(questionIndex);
    if (!testCasesArray) {
      console.error('Test cases array not found for question', questionIndex);
      return;
    }
    testCasesArray.push(
      this.fb.group({
        inputPayload: [''],
        expectedOutput: [''],
        weight: [1],
        visibility: ['PUBLIC']
      })
    );
  }

  loadAssessment(id: number): void {
    this.assessmentService.getAssessment(id).subscribe({
      next: (assessment: AssessmentDetail) => {
        this.populateForm(assessment);
      },
      error: (err: unknown) => {
        this.message = 'Failed to load assessment';
        console.error(err);
      }
    });
  }

  populateForm(assessment: AssessmentDetail): void {
    this.form.patchValue({
      title: assessment.title,
      description: assessment.description || '',
      durationMinutes: assessment.durationMinutes,
      difficulty: assessment.difficulty || 'Medium'
    });

    // Clear existing questions
    while (this.questions.length > 0) {
      this.questions.removeAt(0);
    }

    // Add questions from assessment
    assessment.questions.forEach(q => {
      const questionGroup = this.fb.group({
        title: [q.title, Validators.required],
        prompt: [q.prompt, Validators.required],
        starterCode: [q.starterCode || ''],
        language: [q.language, Validators.required],
        timeLimitSeconds: [q.timeLimitSeconds, Validators.required],
        concepts: this.fb.array([]),
        testCases: this.fb.array([])
      });

      // Add concepts
      const conceptsArray = questionGroup.get('concepts') as FormArray;
      q.conceptWeights.forEach(c => {
        conceptsArray.push(this.fb.group({
          concept: [c.concept, Validators.required],
          weightPercentage: [c.weightPercentage, Validators.required]
        }));
      });

      // Add test cases
      const testCasesArray = questionGroup.get('testCases') as FormArray;
      q.testCases.forEach(tc => {
        testCasesArray.push(this.fb.group({
          inputPayload: [tc.inputPayload || ''],
          expectedOutput: [tc.expectedOutput || ''],
          weight: [tc.weight || 1],
          visibility: [tc.visibility || 'PUBLIC']
        }));
      });

      this.questions.push(questionGroup);
    });
  }

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.message = 'Please fill in all required fields correctly. Check that duration is at least 5 minutes, time limits are at least 10 seconds, and each question has at least one concept and one test case.';
      return;
    }
    
    // Additional validation
    if (this.questions.length === 0) {
      this.message = 'At least one question is required.';
      return;
    }
    
    // Validate each question
    for (let i = 0; i < this.questions.length; i++) {
      const question = this.questions.at(i);
      if (this.concepts(i).length === 0) {
        this.message = `Question ${i + 1} must have at least one concept.`;
        return;
      }
      if (this.testCases(i).length === 0) {
        this.message = `Question ${i + 1} must have at least one test case.`;
        return;
      }
    }
    
    this.saving = true;
    
    const payload = this.form.getRawValue();
    
    // Ensure numeric values are properly set
    if (!payload.durationMinutes || payload.durationMinutes < 5) {
      this.message = 'Duration must be at least 5 minutes.';
      this.saving = false;
      return;
    }
    
    // Validate and clean payload
    const cleanedPayload = {
      ...payload,
      questions: payload.questions.map((q: any) => ({
        ...q,
        timeLimitSeconds: Number(q.timeLimitSeconds) || 60,
        concepts: q.concepts.map((c: any) => ({
          ...c,
          weightPercentage: Number(c.weightPercentage) || 1
        })),
        testCases: q.testCases.map((tc: any) => ({
          ...tc,
          weight: Number(tc.weight) || 1,
          visibility: tc.visibility || 'PUBLIC'
        }))
      }))
    };
    
    console.log('Submitting payload:', cleanedPayload);
    
    const operation = this.isEditMode && this.assessmentId
      ? this.assessmentService.updateAssessment(this.assessmentId, cleanedPayload)
      : this.assessmentService.createAssessment(cleanedPayload);

    operation.subscribe({
      next: () => {
        this.message = this.isEditMode 
          ? 'Assessment updated successfully' 
          : 'Assessment created successfully';
        this.saving = false;
        setTimeout(() => {
          this.router.navigate(['/dashboard']);
        }, 1500);
      },
      error: (err: unknown) => {
        console.error('Assessment operation error:', err);
        let errorMessage = 'Operation failed';
        
        if (err && typeof err === 'object' && 'error' in err) {
          const errorObj = err.error as any;
          
          // Handle validation errors (array of field errors)
          if (Array.isArray(errorObj.error)) {
            errorMessage = 'Validation errors: ' + errorObj.error.join(', ');
          } 
          // Handle single error message
          else if (typeof errorObj.error === 'string') {
            errorMessage = errorObj.error;
          }
          // Handle error object with message
          else if (errorObj.message) {
            errorMessage = errorObj.message;
          }
        }
        
        this.message = errorMessage;
        this.saving = false;
      }
    });
  }

  private createQuestionGroup() {
    return this.fb.group({
      title: ['New Coding Question', [Validators.required, Validators.minLength(1)]],
      prompt: ['Describe the challenge...', [Validators.required, Validators.minLength(1)]],
      starterCode: ['public class Solution { }'],
      language: ['Java', [Validators.required, Validators.minLength(1)]],
      timeLimitSeconds: [60, [Validators.required, Validators.min(10)]],
      concepts: this.fb.array([
        this.fb.group({
          concept: ['Algorithm', [Validators.required, Validators.minLength(1)]],
          weightPercentage: [50, [Validators.required, Validators.min(1)]]
        })
      ], [Validators.required, Validators.minLength(1)]),
      testCases: this.fb.array([
        this.fb.group({
          inputPayload: ['1 2'],
          expectedOutput: ['3'],
          weight: [1],
          visibility: ['PUBLIC']
        })
      ], [Validators.required, Validators.minLength(1)])
    });
  }
}


