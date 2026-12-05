const APPWRITE_CONFIG = {
    endpoint: 'https://nyc.cloud.appwrite.io/v1',
    projectId: '6b11f1a500193f110703',
    databaseId: '6b133fff00048e06fd91',
    collections: {
        eventos: 'eventos',
        usuariosConfig: 'usuarios_config'
    }
};

const { Client, Account, Databases, ID, Query, Permission, Role } = Appwrite;

const client = new Client()
    .setEndpoint(APPWRITE_CONFIG.endpoint)
    .setProject(APPWRITE_CONFIG.projectId);

const account = new Account(client);
const databases = new Databases(client);

// Estado de la aplicación
let currentUser = null;
let configDoc = null;
let eventos = [];
let tabActual = 'futuros';
let modoAuth = 'login';

// Elementos del DOM
const authView = document.getElementById('auth-view');
const appView = document.getElementById('app-view');
const eventsContainer = document.getElementById('events-container');
const countFuturos = document.getElementById('count-futuros');
const countHistorial = document.getElementById('count-historial');
const cleanupStatus = document.getElementById('cleanup-status');
const userGreeting = document.getElementById('user-greeting');

document.addEventListener('DOMContentLoaded', async () => {
    aplicarTemaGuardado();
    inicializarEventosUI();
    await verificarSesion();
});

async function verificarSesion() {
    try {
        currentUser = await account.get();
        mostrarAgenda();
        await cargarConfiguracionYEventos();
    } catch (_) {
        mostrarLogin();
    }
}

function mostrarLogin() {
    authView.classList.remove('hidden');
    appView.classList.add('hidden');
}

function mostrarAgenda() {
    authView.classList.add('hidden');
    appView.classList.remove('hidden');
    userGreeting.textContent = `Hola, ${currentUser.name || currentUser.email}`;
}

// --- AUTENTICACIÓN ---
document.getElementById('tab-login').addEventListener('click', () => setModoAuth('login'));
document.getElementById('tab-register').addEventListener('click', () => setModoAuth('register'));

function setModoAuth(modo) {
    modoAuth = modo;
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const btnSubmit = document.getElementById('btn-auth-submit');
    document.getElementById('auth-msg').textContent = '';

    if (modo === 'login') {
        tabLogin.className = 'btn-primary';
        tabRegister.className = 'btn-secondary';
        btnSubmit.textContent = 'Entrar';
    } else {
        tabRegister.className = 'btn-primary';
        tabLogin.className = 'btn-secondary';
        btnSubmit.textContent = 'Crear cuenta';
    }
}

function normalizarIdentificador(valor) {
    const limpio = valor.trim().toLowerCase();
    if (limpio.includes('@')) return { email: limpio, nombre: limpio.split('@')[0] };
    return { email: `${limpio}@agenda.local`, nombre: limpio };
}

document.getElementById('form-auth').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('auth-msg');
    const btnSubmit = document.getElementById('btn-auth-submit');
    msgEl.textContent = '';
    btnSubmit.disabled = true;

    const rawUser = document.getElementById('auth-user').value;
    const password = document.getElementById('auth-pass').value;
    const { email, nombre } = normalizarIdentificador(rawUser);

    try {
        if (modoAuth === 'register') {
            await account.create(ID.unique(), email, password, nombre);
            await account.createEmailPasswordSession(email, password);
            currentUser = await account.get();

            await databases.createDocument(
                APPWRITE_CONFIG.databaseId,
                APPWRITE_CONFIG.collections.usuariosConfig,
                ID.unique(),
                {
                    user_id: currentUser.$id,
                    frecuencia_borrado: 'mensual',
                    ultima_limpieza: new Date().toISOString()
                },
                [
                    Permission.read(Role.user(currentUser.$id)),
                    Permission.update(Role.user(currentUser.$id)),
                    Permission.delete(Role.user(currentUser.$id))
                ]
            );
        } else {
            await account.createEmailPasswordSession(email, password);
            currentUser = await account.get();
        }

        e.target.reset();
        mostrarAgenda();
        await cargarConfiguracionYEventos();
    } catch (err) {
        msgEl.textContent = err.message || 'No se pudo completar la operación.';
    } finally {
        btnSubmit.disabled = false;
    }
});

document.getElementById('btn-logout').addEventListener('click', async () => {
    try {
        await account.deleteSession('current');
    } catch (_) {}
    currentUser = null;
    configDoc = null;
    eventos = [];
    mostrarLogin();
});

// --- BASE DE DATOS: CONFIGURACIÓN, EVENTOS Y AUTO-LIMPIEZA ---
async function cargarConfiguracionYEventos() {
    // 1. Cargar o crear config del usuario
    const configRes = await databases.listDocuments(
        APPWRITE_CONFIG.databaseId,
        APPWRITE_CONFIG.collections.usuariosConfig,
        [Query.equal('user_id', currentUser.$id)]
    );

    if (configRes.documents.length > 0) {
        configDoc = configRes.documents[0];
    } else {
        configDoc = await databases.createDocument(
            APPWRITE_CONFIG.databaseId,
            APPWRITE_CONFIG.collections.usuariosConfig,
            ID.unique(),
            {
                user_id: currentUser.$id,
                frecuencia_borrado: 'mensual',
                ultima_limpieza: new Date().toISOString()
            },
            [
                Permission.read(Role.user(currentUser.$id)),
                Permission.update(Role.user(currentUser.$id)),
                Permission.delete(Role.user(currentUser.$id))
            ]
        );
    }

    // 2. Cargar eventos del usuario
    const eventosRes = await databases.listDocuments(
        APPWRITE_CONFIG.databaseId,
        APPWRITE_CONFIG.collections.eventos,
        [Query.equal('user_id', currentUser.$id), Query.limit(200)]
    );
    eventos = eventosRes.documents;

    // 3. Auto-limpieza según frecuencia
    await ejecutarLimpiezaAutomatica();
    actualizarBannerConfig();
    renderizarEventos();
}

async function ejecutarLimpiezaAutomatica() {
    if (!configDoc || configDoc.frecuencia_borrado === 'nunca') return;

    const diasMap = { diario: 1, semanal: 7, mensual: 30, trimestral: 90 };
    const diasLimite = diasMap[configDoc.frecuencia_borrado] || 30;
    const ultimaLimpieza = new Date(configDoc.ultima_limpieza).getTime();
    const ahora = Date.now();

    if (ahora - ultimaLimpieza >= diasLimite * 24 * 60 * 60 * 1000) {
        await borrarEventosPasadosEnAppwrite(ahora);
    }
}

async function borrarEventosPasadosEnAppwrite(timestampReferencia) {
    const pasados = eventos.filter(ev => new Date(ev.fecha_hora).getTime() < timestampReferencia);

    for (const ev of pasados) {
        await databases.deleteDocument(
            APPWRITE_CONFIG.databaseId,
            APPWRITE_CONFIG.collections.eventos,
            ev.$id
        );
    }

    eventos = eventos.filter(ev => new Date(ev.fecha_hora).getTime() >= timestampReferencia);

    configDoc = await databases.updateDocument(
        APPWRITE_CONFIG.databaseId,
        APPWRITE_CONFIG.collections.usuariosConfig,
        configDoc.$id,
        { ultima_limpieza: new Date().toISOString() }
    );
}

// --- RENDERIZADO Y CRUD DE EVENTOS ---
function renderizarEventos() {
    const ahora = Date.now();

    const futuros = eventos
        .filter(ev => new Date(ev.fecha_hora).getTime() >= ahora)
        .sort((a, b) => new Date(a.fecha_hora) - new Date(b.fecha_hora));

    const historial = eventos
        .filter(ev => new Date(ev.fecha_hora).getTime() < ahora)
        .sort((a, b) => new Date(b.fecha_hora) - new Date(a.fecha_hora));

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
                <h3 class="event-title">${escaparHTML(ev.titulo)}</h3>
                ${ev.descripcion ? `<p class="event-desc">${escaparHTML(ev.descripcion)}</p>` : ''}
            </div>
            <div class="event-actions">
                <button class="btn-danger-outline btn-sm" onclick="eliminarEvento('${ev.$id}')">Eliminar</button>
            </div>
        `;
        eventsContainer.appendChild(card);
    });
}

document.getElementById('form-event').addEventListener('submit', async (e) => {
    e.preventDefault();
    const titulo = document.getElementById('event-title').value.trim();
    const fecha_hora = new Date(document.getElementById('event-datetime').value).toISOString();
    const descripcion = document.getElementById('event-desc').value.trim();

    const docCreado = await databases.createDocument(
        APPWRITE_CONFIG.databaseId,
        APPWRITE_CONFIG.collections.eventos,
        ID.unique(),
        {
            user_id: currentUser.$id,
            titulo,
            fecha_hora,
            descripcion
        },
        [
            Permission.read(Role.user(currentUser.$id)),
            Permission.update(Role.user(currentUser.$id)),
            Permission.delete(Role.user(currentUser.$id))
        ]
    );

    eventos.push(docCreado);
    cerrarModal('modal-event');
    e.target.reset();
    renderizarEventos();
});

window.eliminarEvento = async function(id) {
    await databases.deleteDocument(
        APPWRITE_CONFIG.databaseId,
        APPWRITE_CONFIG.collections.eventos,
        id
    );
    eventos = eventos.filter(ev => ev.$id !== id);
    renderizarEventos();
};

// --- CONFIGURACIÓN DE BORRADO ---
document.getElementById('form-settings').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nuevaFreq = document.getElementById('cleanup-freq').value;

    configDoc = await databases.updateDocument(
        APPWRITE_CONFIG.databaseId,
        APPWRITE_CONFIG.collections.usuariosConfig,
        configDoc.$id,
        { frecuencia_borrado: nuevaFreq }
    );

    actualizarBannerConfig();
    cerrarModal('modal-settings');
});

document.getElementById('btn-clean-now').addEventListener('click', async () => {
    await borrarEventosPasadosEnAppwrite(Date.now());
    renderizarEventos();
    cerrarModal('modal-settings');
});

function actualizarBannerConfig() {
    const freq = configDoc?.frecuencia_borrado || 'mensual';
    const textos = {
        diario: 'Diaria (cada 24 horas)',
        semanal: 'Semanal (cada 7 días)',
        mensual: 'Mensual (cada 30 días)',
        trimestral: 'Trimestral (cada 90 días)',
        nunca: 'Desactivada (se conserva todo el historial)'
    };
    document.getElementById('cleanup-freq').value = freq;
    cleanupStatus.innerHTML = `Limpieza automática del historial: <strong>${textos[freq]}</strong>`;
}

// --- UI, MENÚ MÓVIL, MODALES Y TEMA ---
function inicializarEventosUI() {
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

    document.addEventListener('click', (e) => {
        if (navActions.classList.contains('open') && !navActions.contains(e.target) && e.target !== btnMenu) {
            toggleMenu();
        }
    });

    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            tabActual = btn.dataset.tab;
            renderizarEventos();
        });
    });

    document.getElementById('btn-new-event').addEventListener('click', () => abrirModal('modal-event'));

    document.getElementById('btn-settings').addEventListener('click', () => {
        abrirModal('modal-settings');
        if (navActions.classList.contains('open')) toggleMenu();
    });

    document.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', () => cerrarModal(btn.dataset.close));
    });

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

function escaparHTML(texto) {
    const div = document.createElement('div');
    div.textContent = texto;
    return div.innerHTML;
}