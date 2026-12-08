import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService, type AuthUser } from '@core/auth/auth.service';
import { Profile } from './profile';

const USER: AuthUser = {
  id: '1',
  fullName: 'Ana Martínez',
  email: 'ana.martinez@pigco.com',
  role: 'COLLABORATOR',
  mustChangePassword: false,
  avatarUrl: '/users/1/avatar?v=3',
};

const MB = 1024 * 1024;

/** Archivo con el tipo y tamaño indicados, sin reservar esa memoria de verdad. */
const imageFile = (name = 'foto.png', type = 'image/png', size = 200 * 1024): File => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('Profile', () => {
  let fixture: ComponentFixture<Profile>;
  let element: HTMLElement;
  let currentUser: ReturnType<typeof signal<AuthUser | null>>;

  // Cada petición queda pendiente hasta que la prueba decide cómo termina, así se
  // puede revisar también el estado "guardando".
  let updateProfile$: Subject<AuthUser>;
  let updateAvatar$: Subject<AuthUser>;
  let deleteAvatar$: Subject<void>;
  let authService: {
    getProfile: ReturnType<typeof vi.fn>;
    updateProfile: ReturnType<typeof vi.fn>;
    updateAvatar: ReturnType<typeof vi.fn>;
    deleteAvatar: ReturnType<typeof vi.fn>;
  };

  const render = (): void => {
    fixture.detectChanges();
  };

  const findButton = (text: string): HTMLButtonElement | undefined =>
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.trim().startsWith(text),
    );

  const alertText = (): string =>
    element.querySelector('.alert .alert-text')?.textContent?.trim() ?? '';

  /** Falla con un mensaje claro si la página no muestra lo que la prueba espera. */
  const required = <T>(value: T | null | undefined, what: string): T => {
    if (value === null || value === undefined) {
      throw new Error(`La página no muestra ${what}.`);
    }
    return value;
  };

  const clickButton = (text: string): void => {
    required(findButton(text), `el botón "${text}"`).click();
  };

  const nameInput = (): HTMLInputElement | null =>
    element.querySelector<HTMLInputElement>('input[aria-label="Nombre completo"]');

  const getNameInput = (): HTMLInputElement => required(nameInput(), 'el campo del nombre');

  const dropzone = (): HTMLElement =>
    required(element.querySelector<HTMLElement>('.profile-dropzone'), 'la zona para soltar');

  const typeName = (value: string): void => {
    const input = getNameInput();
    input.value = value;
    input.dispatchEvent(new Event('input'));
    render();
  };

  const chooseFile = (file: File): HTMLInputElement => {
    const input = required(
      element.querySelector<HTMLInputElement>('#profile-avatar-input'),
      'el selector de archivo',
    );
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    // jsdom no deja asignar la ruta de un input de archivo: se simula la que pondría el navegador.
    let value = `C:\\fakepath\\${file.name}`;
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => value,
      set: (next: string) => (value = next),
    });
    input.dispatchEvent(new Event('change'));
    render();
    return input;
  };

  /** jsdom no implementa `DragEvent`: se arma un evento con los datos que usa la página. */
  const drag = (
    type: 'dragover' | 'dragleave' | 'drop',
    init: { files?: File[]; relatedTarget?: Node | null } = {},
  ): Event => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: init.files ?? [] } });
    Object.defineProperty(event, 'relatedTarget', { value: init.relatedTarget ?? null });
    dropzone().dispatchEvent(event);
    render();
    return event;
  };

  beforeEach(async () => {
    currentUser = signal<AuthUser | null>(USER);
    authService = {
      getProfile: vi.fn(() => of(USER)),
      updateProfile: vi.fn(() => (updateProfile$ = new Subject())),
      updateAvatar: vi.fn(() => (updateAvatar$ = new Subject())),
      deleteAvatar: vi.fn(() => (deleteAvatar$ = new Subject())),
    };
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:vista-previa');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [
        {
          provide: AuthService,
          useValue: {
            ...authService,
            currentUser: currentUser.asReadonly(),
            avatarSrc: signal<string | null>('blob:foto-guardada'),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Profile);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    render();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('muestra los datos de la cuenta y refresca el perfil al abrirse', () => {
    expect(authService.getProfile).toHaveBeenCalledTimes(1);
    expect(element.textContent).toContain('Ana Martínez');
    expect(element.textContent).toContain('ana.martinez@pigco.com');
    expect(element.querySelector('.profile-avatar img')?.getAttribute('src')).toBe(
      'blob:foto-guardada',
    );
  });

  describe('Nombre', () => {
    beforeEach(() => {
      clickButton('Editar');
      render();
    });

    it('abre la edición con el nombre actual y solo permite guardar un cambio real', () => {
      expect(nameInput()?.value).toBe('Ana Martínez');
      expect(findButton('Guardar')?.disabled).toBe(true);

      typeName('   ');
      expect(findButton('Guardar')?.disabled).toBe(true);

      typeName('  Ana Martínez  ');
      expect(findButton('Guardar')?.disabled).toBe(true);

      typeName('Ana María Martínez');
      expect(findButton('Guardar')?.disabled).toBe(false);
    });

    it('bloquea el formulario mientras guarda y al terminar avisa y cierra la edición', () => {
      typeName('Ana María Martínez');
      clickButton('Guardar');
      render();

      expect(authService.updateProfile).toHaveBeenCalledWith('Ana María Martínez');
      expect(nameInput()?.disabled).toBe(true);
      expect(findButton('Cancelar')?.disabled).toBe(true);
      expect(findButton('Guardar')?.disabled).toBe(true);

      currentUser.set({ ...USER, fullName: 'Ana María Martínez' });
      updateProfile$.next({ ...USER, fullName: 'Ana María Martínez' });
      updateProfile$.complete();
      render();

      expect(nameInput()).toBeNull();
      expect(alertText()).toBe('Tu nombre se actualizó correctamente.');
      expect(element.querySelector('.alert')?.getAttribute('role')).toBe('status');
    });

    it('si falla, conserva lo escrito para reintentar y lo explica', () => {
      typeName('Ana María Martínez');
      clickButton('Guardar');
      updateProfile$.error(new Error('500'));
      render();

      expect(nameInput()?.value).toBe('Ana María Martínez');
      expect(nameInput()?.disabled).toBe(false);
      expect(alertText()).toBe('No se pudo actualizar tu nombre. Intenta nuevamente.');
      expect(element.querySelector('.alert')?.getAttribute('role')).toBe('alert');
    });

    it('Enter guarda y Escape cancela sin guardar', () => {
      typeName('Ana María Martínez');
      getNameInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(authService.updateProfile).toHaveBeenCalledTimes(1);
      updateProfile$.next({ ...USER, fullName: 'Ana María Martínez' });
      updateProfile$.complete();
      render();

      clickButton('Editar');
      render();
      typeName('Otro nombre');
      getNameInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      render();

      expect(nameInput()).toBeNull();
      expect(authService.updateProfile).toHaveBeenCalledTimes(1);
    });
  });

  describe('Validación de la foto', () => {
    const invalidFiles: [string, File, string][] = [
      [
        'un formato no permitido',
        imageFile('foto.gif', 'image/gif'),
        'Selecciona una imagen válida en formato JPG, PNG o WebP.',
      ],
      ['un archivo que no es imagen', imageFile('cv.pdf', 'application/pdf'), 'Selecciona una'],
      [
        'un archivo vacío',
        imageFile('foto.png', 'image/png', 0),
        'El archivo seleccionado está vacío.',
      ],
      [
        'una imagen de más de 5 MB',
        imageFile('foto.jpg', 'image/jpeg', 5 * MB + 1),
        'La imagen no debe superar los 5 MB.',
      ],
    ];

    for (const [description, file, message] of invalidFiles) {
      it(`rechaza ${description} sin mostrar vista previa`, () => {
        chooseFile(file);

        expect(alertText()).toContain(message);
        expect(URL.createObjectURL).not.toHaveBeenCalled();
        expect(element.querySelector('.profile-file')).toBeNull();
      });
    }

    it('acepta JPG, PNG y WebP de hasta 5 MB exactos', () => {
      for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
        chooseFile(imageFile('foto', type, 5 * MB));
        expect(alertText()).toBe('');
        clickButton('Cancelar');
        render();
      }
      expect(URL.createObjectURL).toHaveBeenCalledTimes(3);
    });

    it('muestra la vista previa, el nombre y el tamaño del archivo elegido', () => {
      const input = chooseFile(imageFile('mi-foto.png', 'image/png', Math.round(1.5 * MB)));

      expect(element.querySelector('.profile-avatar img')?.getAttribute('src')).toBe(
        'blob:vista-previa',
      );
      expect(element.textContent).toContain('Vista previa sin guardar');
      expect(element.querySelector('.profile-file')?.textContent).toContain('mi-foto.png');
      expect(element.querySelector('.profile-file')?.textContent).toContain('1.5 MB');
      // Se limpia para poder volver a elegir el mismo archivo.
      expect(input.value).toBe('');
    });

    it('un archivo inválido no descarta la foto que ya estaba elegida', () => {
      chooseFile(imageFile('buena.png'));
      chooseFile(imageFile('mala.gif', 'image/gif'));

      expect(element.querySelector('.profile-file')?.textContent).toContain('buena.png');
      expect(alertText()).toContain('Selecciona una imagen válida');
    });
  });

  describe('Arrastrar y soltar', () => {
    it('resalta la zona al arrastrar encima y evita que el navegador abra el archivo', () => {
      const event = drag('dragover');

      expect(event.defaultPrevented).toBe(true);
      expect(dropzone().classList).toContain('is-dragging');
    });

    it('no quita el resalte al pasar sobre un elemento interno, sí al salir de la zona', () => {
      drag('dragover');

      drag('dragleave', { relatedTarget: dropzone().querySelector('i') });
      expect(dropzone().classList).toContain('is-dragging');

      drag('dragleave', { relatedTarget: document.body });
      expect(dropzone().classList).not.toContain('is-dragging');
    });

    it('al soltar una imagen válida la deja lista para guardar', () => {
      drag('dragover');
      const event = drag('drop', { files: [imageFile('arrastrada.webp', 'image/webp')] });

      expect(event.defaultPrevented).toBe(true);
      expect(element.querySelector('.profile-file')?.textContent).toContain('arrastrada.webp');
      expect(findButton('Guardar foto')).toBeDefined();
    });

    it('al soltar un archivo inválido lo explica y quita el resalte', () => {
      drag('dragover');
      drag('drop', { files: [imageFile('notas.txt', 'text/plain')] });

      expect(alertText()).toContain('Selecciona una imagen válida');
      expect(element.querySelector('.profile-dropzone')?.classList).not.toContain('is-dragging');
    });

    it('soltar sin archivos no hace nada', () => {
      drag('drop');

      expect(alertText()).toBe('');
      expect(element.querySelector('.profile-file')).toBeNull();
    });
  });

  describe('Guardar y quitar la foto', () => {
    it('sube la foto elegida, bloquea los botones mientras tanto y avisa al terminar', () => {
      const file = imageFile('nueva.png');
      chooseFile(file);
      clickButton('Guardar foto');
      render();

      expect(authService.updateAvatar).toHaveBeenCalledWith(file);
      expect(findButton('Guardando')?.disabled).toBe(true);
      expect(findButton('Cancelar')?.disabled).toBe(true);

      updateAvatar$.next(USER);
      updateAvatar$.complete();
      render();

      expect(element.querySelector('.profile-file')).toBeNull();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-previa');
      expect(alertText()).toBe('Tu foto de perfil se actualizó correctamente.');
    });

    it('si la subida falla, conserva la selección para reintentar', () => {
      chooseFile(imageFile('nueva.png'));
      clickButton('Guardar foto');
      updateAvatar$.error(new Error('500'));
      render();

      expect(element.querySelector('.profile-file')?.textContent).toContain('nueva.png');
      expect(findButton('Guardar foto')?.disabled).toBe(false);
      expect(alertText()).toBe('No se pudo actualizar la foto de perfil. Intenta nuevamente.');
    });

    it('cancelar la selección vuelve a la foto guardada y libera la vista previa', () => {
      chooseFile(imageFile('nueva.png'));
      clickButton('Cancelar');
      render();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-previa');
      expect(element.querySelector('.profile-avatar img')?.getAttribute('src')).toBe(
        'blob:foto-guardada',
      );
      expect(element.querySelector('.profile-dropzone')).not.toBeNull();
    });

    it('pide confirmación antes de quitar la foto', () => {
      clickButton('Quitar foto');
      render();
      expect(authService.deleteAvatar).not.toHaveBeenCalled();

      clickButton('No');
      render();
      expect(findButton('Quitar foto')).toBeDefined();

      clickButton('Quitar foto');
      render();
      clickButton('Sí, quitar');
      expect(authService.deleteAvatar).toHaveBeenCalledTimes(1);

      currentUser.set({ ...USER, avatarUrl: null });
      deleteAvatar$.next();
      deleteAvatar$.complete();
      render();

      expect(alertText()).toBe('Se quitó tu foto de perfil.');
      expect(findButton('Quitar foto')).toBeUndefined();
    });

    it('no ofrece quitar la foto mientras hay otra elegida sin guardar', () => {
      chooseFile(imageFile('nueva.png'));

      expect(findButton('Quitar foto')).toBeUndefined();
    });

    it('libera la vista previa al salir de la página', () => {
      chooseFile(imageFile('nueva.png'));
      fixture.destroy();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-previa');
    });
  });
});
