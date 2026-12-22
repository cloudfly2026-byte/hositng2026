'use client';

import * as React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Grid from '@mui/material/Grid';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import TextField from '@mui/material/TextField';
import StorageRoundedIcon from '@mui/icons-material/StorageRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import TerminalRoundedIcon from '@mui/icons-material/TerminalRounded';
import KeyRoundedIcon from '@mui/icons-material/KeyRounded';
import { ModuleStateContainer } from '../../components/ModuleStateContainer';
import { defaultApiClient } from '../../modules/api-client';

export default function DatabasesPage() {
  const [databases, setDatabases] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [ssoLoading, setSsoLoading] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Create DB modal
  const [openCreate, setOpenCreate] = React.useState(false);
  const [dbName, setDbName] = React.useState('');
  const [dbUser, setDbUser] = React.useState('');
  const [dbPass, setDbPass] = React.useState('');

  // Change password modal
  const [pwdTargetDb, setPwdTargetDb] = React.useState<string | null>(null);
  const [newDbPass, setNewDbPass] = React.useState('');

  const loadDatabases = React.useCallback(async () => {
    setLoading(true);
    try {
      const list = await defaultApiClient.listDatabases();
      setDatabases(Array.isArray(list) ? list : []);
    } catch {
      setDatabases([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadDatabases();
  }, [loadDatabases]);

  const handleOpenPhpMyAdmin = async () => {
    setSsoLoading(true);
    try {
      const { ssoUrl } = await defaultApiClient.getPhpMyAdminSso();
      window.open(ssoUrl, '_blank', 'noopener,noreferrer');
    } catch {
      window.open('https://pma.velupi.com', '_blank', 'noopener,noreferrer');
    } finally {
      setSsoLoading(false);
    }
  };

  const handleCreateDb = async () => {
    setErrorMsg(null);
    if (!dbName.trim() || !dbUser.trim() || !dbPass) {
      setErrorMsg('Nombre, usuario y contraseña de base de datos son obligatorios.');
      return;
    }
    try {
      await defaultApiClient.createDatabase({
        databaseName: dbName.trim(),
        dbUser: dbUser.trim(),
        password: dbPass,
        type: 'MYSQL',
      });
      setFeedback(`Base de datos '${dbName.trim()}' creada.`);
      setOpenCreate(false);
      setDbName('');
      setDbUser('');
      setDbPass('');
      await loadDatabases();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al crear base de datos.');
    }
  };

  const handleChangePwd = async () => {
    if (!pwdTargetDb || !newDbPass) return;
    try {
      await defaultApiClient.changeDatabasePassword(pwdTargetDb, newDbPass);
      setFeedback(`Contraseña actualizada para '${pwdTargetDb}'.`);
      setPwdTargetDb(null);
      setNewDbPass('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al cambiar contraseña.');
    }
  };

  const handleDeleteDb = async (databaseName: string) => {
    try {
      await defaultApiClient.deleteDatabase(databaseName);
      setFeedback(`Base de datos '${databaseName}' eliminada.`);
      await loadDatabases();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al eliminar base de datos.');
    }
  };

  const state = loading ? 'loading' : databases.length === 0 ? 'empty' : 'success';

  return (
    <Box>
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, color: '#2D1B17', mb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <StorageRoundedIcon sx={{ color: '#FF6B00', fontSize: '2rem' }} /> Databases
          </Typography>
          <Typography variant="body1" sx={{ color: '#667085' }}>
            Gestión segura de bases de datos MariaDB/MySQL, usuarios con privilegios acotados y acceso web.
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <Button
            variant="outlined"
            startIcon={<TerminalRoundedIcon />}
            onClick={handleOpenPhpMyAdmin}
            disabled={ssoLoading}
            sx={{ borderColor: '#F2E8DC', color: '#2D1B17', backgroundColor: '#FFFFFF', textTransform: 'none', borderRadius: 2, '&:hover': { borderColor: '#FF6B00', backgroundColor: '#FFFDF9' } }}
          >
            {ssoLoading ? 'Conectando SSO...' : 'phpMyAdmin'}
          </Button>
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={() => setOpenCreate(true)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, backgroundColor: '#FF6B00', '&:hover': { backgroundColor: '#E85A00' } }}
          >
            Nueva Base de Datos
          </Button>
        </Box>
      </Box>

      {feedback && <Alert severity="success" sx={{ mb: 3 }} onClose={() => setFeedback(null)}>{feedback}</Alert>}
      {errorMsg && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setErrorMsg(null)}>{errorMsg}</Alert>}

      <ModuleStateContainer state={state} emptyTitle="Sin bases de datos" emptyMessage="Crea tu primera base de datos MySQL para tu sitio PHP.">
        <Grid container spacing={3}>
          {databases.map((db) => (
            <Grid item xs={12} key={db.id || db.databaseName}>
              <Paper
                sx={{
                  p: 3,
                  backgroundColor: '#FFFFFF',
                  borderRadius: 3,
                  border: '1px solid #F2E8DC',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 2,
                }}
              >
                <Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                    <Typography variant="h6" sx={{ color: '#2D1B17', fontWeight: 700 }}>
                      {db.databaseName}
                    </Typography>
                    <Chip label={db.type || 'MYSQL'} size="small" sx={{ fontWeight: 600, fontSize: '0.75rem', backgroundColor: '#FFF4E5', color: '#FF6B00' }} />
                  </Box>
                  <Typography variant="body2" sx={{ color: '#667085' }}>
                    Usuario: <strong>{db.dbUser}</strong> | Cotejamiento: <code>{db.charset || 'utf8mb4'}</code> | Host: {db.host || 'localhost'}:{db.port || 3306}
                  </Typography>
                </Box>

                <Box sx={{ display: 'flex', gap: 1.5 }}>
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<KeyRoundedIcon />}
                    onClick={() => setPwdTargetDb(db.databaseName)}
                    sx={{ borderColor: '#F2E8DC', color: '#2D1B17', textTransform: 'none', borderRadius: 2, '&:hover': { borderColor: '#FF6B00', backgroundColor: '#FFF8ED' } }}
                  >
                    Cambiar Contraseña
                  </Button>
                  <Button variant="outlined" size="small" color="error" onClick={() => handleDeleteDb(db.databaseName)} sx={{ textTransform: 'none', borderRadius: 2 }}>
                    Eliminar
                  </Button>
                </Box>
              </Paper>
            </Grid>
          ))}
        </Grid>
      </ModuleStateContainer>

      <Dialog open={openCreate} onClose={() => setOpenCreate(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Nueva Base de Datos MySQL</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <TextField label="Nombre de Base de Datos" value={dbName} onChange={(e) => setDbName(e.target.value)} size="small" fullWidth />
          <TextField label="Usuario DB" value={dbUser} onChange={(e) => setDbUser(e.target.value)} size="small" fullWidth />
          <TextField label="Contraseña" type="password" value={dbPass} onChange={(e) => setDbPass(e.target.value)} size="small" fullWidth />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOpenCreate(false)} sx={{ textTransform: 'none', color: '#667085' }}>Cancelar</Button>
          <Button onClick={handleCreateDb} variant="contained" color="primary" sx={{ textTransform: 'none', fontWeight: 700 }}>Crear Base de Datos</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(pwdTargetDb)} onClose={() => setPwdTargetDb(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Cambiar Contraseña: {pwdTargetDb}</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <TextField label="Nueva Contraseña" type="password" value={newDbPass} onChange={(e) => setNewDbPass(e.target.value)} size="small" fullWidth />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setPwdTargetDb(null)} sx={{ textTransform: 'none', color: '#667085' }}>Cancelar</Button>
          <Button onClick={handleChangePwd} variant="contained" color="primary" sx={{ textTransform: 'none', fontWeight: 700 }}>Actualizar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
