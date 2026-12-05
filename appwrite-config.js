const APPWRITE_CONFIG = {
    endpoint: 'https://nyc.cloud.appwrite.io/v1', // Cambiá si usás otra región o self-hosted
    projectId: '6b11f1a500193f110703',
    databaseId: '6b133fff00048e06fd91', // O el ID que te haya asignado Appwrite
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