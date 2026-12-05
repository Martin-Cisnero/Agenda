// Estado inicial (simulado hasta conectar Appwrite en el siguiente paso)
let eventos = JSON.parse(localStorage.getItem('mock_eventos')) || [
    {
        $id: '1',
        titulo: 'Reunión de proyecto',
        descripcion: 'Revisar estructura de base de datos en Appwrite',
        fecha_hora: new Date(Date.now() + 86400000 * 2).toISOString() // En 2 días
    },
    {
        $id: '2',
        titulo: 'Pago de servicios',
        descripcion: 'Internet y luz',
        fecha_hora: new Date(Date.now() - 86400000 * 3).toISOString() // Hace 3 días (Historial)
    }
];

let configUsuario = JSON.parse(localStorage.getItem('mock_config')) || {
    frecuencia_borrado: 'mensual',
    ultima_limpieza: new Date().toISOString()
};

let tabActual = 'futuros'; // 'futuros' | 'historial'

// Referencias al DOM
const eventsContainer = document.getElementById('events-container');
const countFuturos = document.getElementById('count-futuros');
const countHistorial = document.getElementById('count-historial');
const cleanupStatus = document.getElementById('cleanup-status');

// Inicialización
document.addEventListener('DOMContentLoaded', () => {
    aplicarTemaGuardado();
    ejecutarLimpiezaAutomatica();
    actualizarBannerConfig();
    renderizarEventos();
    inicializarEventosUI();
});

// 1. Lógica de Limpieza Automática según frecuencia
function ejecutarLimpiezaAutomatica() {
    const freq = configUsuario.frecuencia_borrado;
    if (freq === 'nunca') return;

    const diasMap = {
        diario: 1,
        semanal: 7,
        mensual: 30,
        trimestral: 90
    };

    const diasLimite = diasMap[freq] || 30;
    const ultimaLimpieza = new Date(configUsuario.ultima_limpieza).getTime();
    const ahora = Date.now();
    const msTranscurridos = ahora - ultimaLimpieza;
    const msLimite = diasLimite * 24 * 60 * 60 * 1000;

    if (msTranscurridos >= msLimite) {
        // Borra únicamente los eventos que ya pasaron (historial)
        eventos = eventos.filter(ev => new Date(ev.fecha_hora).getTime() >= ahora);
        configUsuario.ultima_limpieza = new Date().toISOString();
        guardarDatosLocales();
    }
}

// 2. Renderizado y clasificación (Próximos vs Historial)
function renderizarEventos() {
    const ahora = Date.now();

    const futuros = eventos
        .filter(ev => new Date(ev.fecha_hora).getTime() >= ahora)
        .sort((a, b) => new Date(a.fecha_hora) - new Date(b.fecha_hora)); // Más cercano primero

    const historial = eventos
        .filter(ev => new Date(ev.fecha_hora).getTime() < ahora)
        .sort((a, b) => new Date(b.fecha_hora) - new Date(a.fecha_hora)); // Más reciente primero

    countFuturos.textContent = futuros.length;
    countHistorial.textContent = historial.length;

    const listaMostrar = tabActual === 'futuros' ? futuros : historial;
    eventsContainer.innerHTML = '';

    if (listaMostrar.length === 0) {
        eventsContainer.innerHTML = `
            <div class="empty-state">
                <p>${tabActual === 'futuros' 
                    ? 'No tenés eventos próximos agendados.' 
                    : 'Tu historial de eventos está vacío.'}</p>
            </div>
        `;
        return;
    }

    listaMostrar.forEach(ev => {
        const fechaObj = new Date(ev.fecha_hora);
        const fechaFormateada = fechaObj.toLocaleDateString('es-AR', {
            weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
        });
        const horaFormateada = fechaObj.toLocaleTimeString('es-AR', {
            hour: '2-digit', minute: '2-digit'
        });

        const card = document.createElement('article');
        card.className = `event-card ${tabActual === 'historial' ? 'past' : ''}`;
        card.innerHTML = `
            <div>
                <div class="event-date">📅 ${fechaFormateada} • 🕒 ${horaFormateada} hs</div>
                <h3 class="event-title">${ev.titulo}</h3>
                ${ev.descripcion ? `<p class="event-desc">${ev.descripcion}</p>` : ''}
            </div>
            <div class="event-actions">
                <button class="btn-danger-outline btn-sm" onclick="eliminarEvento('${ev.$id}')">Eliminar</button>
            </div>
        `;
        eventsContainer.appendChild(card);
    });
}

// 3. Crear y Eliminar Eventos
document.getElementById('form-event').addEventListener('submit', (e) => {
    e.preventDefault();
    const titulo = document.getElementById('event-title').value.trim();
    const fecha_hora = new Date(document.getElementById('event-datetime').value).toISOString();
    const descripcion = document.getElementById('event-desc').value.trim();

    const nuevoEvento = {
        $id: Date.now().toString(),
        titulo,
        fecha_hora,
        descripcion
    };

    eventos.push(nuevoEvento);
    guardarDatosLocales();
    cerrarModal('modal-event');
    e.target.reset();
    renderizarEventos();
});

window.eliminarEvento = function(id) {
    eventos = eventos.filter(ev => ev.$id !== id);
    guardarDatosLocales();
    renderizarEventos();
};

// 4. Configuración de Auto-borrado
document.getElementById('form-settings').addEventListener('submit', (e) => {
    e.preventDefault();
    configUsuario.frecuencia_borrado = document.getElementById('cleanup-freq').value;
    guardarDatosLocales();
    actualizarBannerConfig();
    cerrarModal('modal-settings');
});

document.getElementById('btn-clean-now').addEventListener('click', () => {
    const ahora = Date.now();
    eventos = eventos.filter(ev => new Date(ev.fecha_hora).getTime() >= ahora);
    configUsuario.ultima_limpieza = new Date().toISOString();
    guardarDatosLocales();
    renderizarEventos();
    cerrarModal('modal-settings');
});

function actualizarBannerConfig() {
    const textos = {
        diario: 'Diaria (cada 24 horas)',
        semanal: 'Semanal (cada 7 días)',
        mensual: 'Mensual (cada 30 días)',
        trimestral: 'Trimestral (cada 90 días)',
        nunca: 'Desactivada (se conserva todo el historial)'
    };
    document.getElementById('cleanup-freq').value = configUsuario.frecuencia_borrado;
    cleanupStatus.innerHTML = `Limpieza automática del historial: <strong>${textos[configUsuario.frecuencia_borrado]}</strong>`;
}

// 5. Utilidades de UI, Menú Móvil, Modales y Tema
function inicializarEventosUI() {
    // Control del Menú Hamburguesa en móviles
    const btnMenu = document.getElementById('btn-menu');
    const navActions = document.getElementById('nav-actions');

    const toggleMenu = () => {
        btnMenu.classList.toggle('open');
        navActions.classList.toggle('open');
    };

    btnMenu.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMenu();
    });

    // Cerrar el menú hamburguesa móvil si hacés clic en cualquier botón o sección externa
    document.addEventListener('click', (e) => {
        if (navActions.classList.contains('open') && !navActions.contains(e.target) && e.target !== btnMenu) {
            toggleMenu();
        }
    });

    // Pestañas
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            tabActual = btn.dataset.tab;
            renderizarEventos();
        });
    });

    // Abrir modales (y cerrar menú móvil si estaba abierto)
    document.getElementById('btn-new-event').addEventListener('click', () => {
        abrirModal('modal-event');
    });

    document.getElementById('btn-settings').addEventListener('click', () => {
        abrirModal('modal-settings');
        if (navActions.classList.contains('open')) toggleMenu();
    });

    // Cerrar modales
    document.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', () => cerrarModal(btn.dataset.close));
    });

    // Cambio de tema
    document.getElementById('btn-theme').addEventListener('click', () => {
        const html = document.documentElement;
        const nuevoTema = html.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        html.setAttribute('data-theme', nuevoTema);
        localStorage.setItem('agenda_theme', nuevoTema);
    });
}

function abrirModal(id) { document.getElementById(id).classList.remove('hidden'); }
function cerrarModal(id) { document.getElementById(id).classList.add('hidden'); }

function aplicarTemaGuardado() {
    const tema = localStorage.getItem('agenda_theme') || 'light';
    document.documentElement.setAttribute('data-theme', tema);
}

function guardarDatosLocales() {
    localStorage.setItem('mock_eventos', JSON.stringify(eventos));
    localStorage.setItem('mock_config', JSON.stringify(configUsuario));
}