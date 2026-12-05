let modoAuth = 'login'; // 'login' | 'register'

const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const btnSubmit = document.getElementById('btn-auth-submit');
const authMsg = document.getElementById('auth-msg');
const formAuth = document.getElementById('form-auth');

// Si ya hay sesión activa, redirige a la agenda
document.addEventListener('DOMContentLoaded', async () => {
    const tema = localStorage.getItem('agenda_theme') || 'light';
    document.documentElement.setAttribute('data-theme', tema);

    try {
        await account.get();
        window.location.href = 'agenda.html';
    } catch (_) {
        // Sin sesión activa: se queda en login
    }
});

tabLogin.addEventListener('click', () => {
    modoAuth = 'login';
    tabLogin.className = 'btn-primary';
    tabRegister.className = 'btn-secondary';
    btnSubmit.textContent = 'Entrar';
    authMsg.textContent = '';
});

tabRegister.addEventListener('click', () => {
    modoAuth = 'register';
    tabRegister.className = 'btn-primary';
    tabLogin.className = 'btn-secondary';
    btnSubmit.textContent = 'Crear cuenta';
    authMsg.textContent = '';
});

function normalizarIdentificador(valor) {
    const limpio = valor.trim().toLowerCase();
    if (limpio.includes('@')) return { email: limpio, nombre: limpio.split('@')[0] };
    return { email: `${limpio}@agenda.local`, nombre: limpio };
}

formAuth.addEventListener('submit', async (e) => {
    e.preventDefault();
    authMsg.textContent = '';
    btnSubmit.disabled = true;

    const rawUser = document.getElementById('auth-user').value;
    const password = document.getElementById('auth-pass').value;
    const { email, nombre } = normalizarIdentificador(rawUser);

    try {
        if (modoAuth === 'register') {
            await account.create(ID.unique(), email, password, nombre);
            await account.createEmailPasswordSession(email, password);
            const user = await account.get();

            // Crea configuración inicial en usuarios_config
            await databases.createDocument(
                APPWRITE_CONFIG.databaseId,
                APPWRITE_CONFIG.collections.usuariosConfig,
                ID.unique(),
                {
                    user_id: user.$id,
                    frecuencia_borrado: 'mensual',
                    ultima_limpieza: new Date().toISOString()
                },
                [
                    Permission.read(Role.user(user.$id)),
                    Permission.update(Role.user(user.$id)),
                    Permission.delete(Role.user(user.$id))
                ]
            );
        } else {
            await account.createEmailPasswordSession(email, password);
        }

        window.location.href = 'agenda.html';
    } catch (err) {
        authMsg.textContent = err.message || 'No se pudo completar la operación.';
    } finally {
        btnSubmit.disabled = false;
    }
});