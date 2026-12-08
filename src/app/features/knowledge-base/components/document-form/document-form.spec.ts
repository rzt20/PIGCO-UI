import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentForm } from './document-form';

describe('DocumentForm', () => {
  let component: DocumentForm;
  let fixture: ComponentFixture<DocumentForm>;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [DocumentForm] }).compileComponents();

    fixture = TestBed.createComponent(DocumentForm);
    component = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('rechaza un nombre compuesto solo por espacios', () => {
    const title = component.documentForm.controls.title;

    title.setValue('   ');

    expect(title.invalid).toBe(true);
    expect(title.hasError('required')).toBe(true);
  });

  it('acepta un nombre con texto', () => {
    const title = component.documentForm.controls.title;

    title.setValue('  Manual  ');

    expect(title.valid).toBe(true);
  });

  it('muestra el error y marca el campo como inválido al tocarlo con espacios', () => {
    const input = element.querySelector<HTMLInputElement>('#title') as HTMLInputElement;

    input.value = '   ';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(input.classList).toContain('is-invalid');
    expect(element.textContent).toContain('Ingresa un nombre válido.');
  });

  it('no muestra el error antes de que el usuario toque el campo', () => {
    const input = element.querySelector<HTMLInputElement>('#title') as HTMLInputElement;

    expect(input.classList).not.toContain('is-invalid');
    expect(element.textContent).not.toContain('Ingresa un nombre válido.');
  });

  it('muestra el selector de archivos y el estado vacío en español', () => {
    expect(element.textContent).toContain('Seleccionar archivo');
    expect(element.textContent).toContain('Ningún archivo seleccionado');
    expect(element.textContent).not.toContain('Choose File');
    expect(element.textContent).not.toContain('No file chosen');
  });

  it('acepta los formatos permitidos y los expone en el atributo accept', () => {
    const input = element.querySelector<HTMLInputElement>('#documentFile') as HTMLInputElement;
    const file = new File(['x'], 'manual.pdf', { type: 'application/pdf' });

    expect(input.getAttribute('accept')).toBe('.pdf,.docx,.xlsx,.pptx');

    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));

    expect(component.selectedFile).toBe(file);
    expect(component.fileError).toBe('');
    fixture.detectChanges();

    expect(element.textContent).toContain('manual.pdf');
    expect(element.textContent).not.toContain('Ningún archivo seleccionado');
  });

  it('rechaza un archivo con formato no permitido', () => {
    const input = element.querySelector<HTMLInputElement>('#documentFile') as HTMLInputElement;
    const file = new File(['x'], 'manual.exe', { type: 'application/x-msdownload' });

    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));

    expect(component.selectedFile).toBeNull();
    expect(component.fileError).toContain('Formato no permitido');
  });

  const selectFile = (file: File): void => {
    const input = element.querySelector<HTMLInputElement>('#documentFile') as HTMLInputElement;

    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  it('muestra los formatos permitidos y el tamaño máximo', () => {
    expect(element.textContent).toContain('Formatos permitidos: PDF, DOCX, XLSX y PPTX.');
    expect(element.textContent).toContain('Tamaño máximo: 10 MB.');
  });

  it('rechaza un archivo vacío', () => {
    const file = new File([], 'manual.pdf', { type: 'application/pdf' });

    selectFile(file);

    expect(component.fileError).toBe('El archivo no puede estar vacío.');
    expect(component.selectedFile).toBeNull();
    expect(element.textContent).toContain('El archivo no puede estar vacío.');
  });

  it('valida el tamaño antes que el formato, igual que el backend', () => {
    const file = new File(['x'], 'manual.txt', { type: 'text/plain' });

    Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 });
    selectFile(file);

    expect(component.fileError).toBe('El archivo no puede superar los 10 MB.');
    expect(component.selectedFile).toBeNull();
  });

  it('rechaza un archivo mayor a 10 MB', () => {
    const file = new File(['x'], 'manual.pdf', { type: 'application/pdf' });

    Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 });
    selectFile(file);

    expect(component.fileError).toBe('El archivo no puede superar los 10 MB.');
    expect(component.selectedFile).toBeNull();
    expect(element.textContent).toContain('El archivo no puede superar los 10 MB.');
  });

  it('acepta un archivo de 10 MB y muestra su tamaño', () => {
    const file = new File(['x'], 'manual.pdf', { type: 'application/pdf' });

    Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 });
    selectFile(file);

    expect(component.fileError).toBe('');
    expect(component.selectedFile).toBe(file);
    expect(element.textContent).toContain('manual.pdf (10.0 MB)');
  });

  it('emite el título recortado al enviar un formulario válido', () => {
    const emitted: { title: string }[] = [];
    const file = new File(['x'], 'manual.pdf', { type: 'application/pdf' });

    component.documentSubmitted.subscribe((value) => emitted.push(value));
    component.selectedFile = file;
    component.documentForm.patchValue({ title: '  Manual  ' });

    component.onSubmit();

    expect(emitted).toHaveLength(1);
    expect(emitted[0].title).toBe('Manual');
  });

  it('muestra el mensaje recibido del padre como alert dentro del formulario', () => {
    const message = 'El documento no cumple los requisitos permitidos.';

    fixture.componentRef.setInput('uploadError', message);
    fixture.detectChanges();

    const alert = element.querySelector<HTMLElement>('.alert-danger');

    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toContain(message);
  });
});
