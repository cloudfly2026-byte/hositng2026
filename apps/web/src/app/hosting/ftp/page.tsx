'use client';

import * as React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import FolderSharedRoundedIcon from '@mui/icons-material/FolderSharedRounded';
import { defaultApiClient } from '../../../modules/api-client';

export default function FtpAccountsPage() {
  const [sites, setSites] = React.useState<any[]>([]);
  const [selectedDomain, setSelectedDomain] = React.useState<string>('');
  const [ftpAccounts, setFtpAccounts] = React.useState<any[]>([]);
  const [openModal, setOpenModal] = React.useState(false);
  const [ftpUser, setFtpUser] = React.useState('');
  const [ftpPassword, setFtpPassword] = React.useState('');
  const [ftpPath, setFtpPath] = React.useState('/public_html');
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const loadSites = React.useCallback(async () => {
    try {
      const list = await defaultApiClient.listHostingSites();
      if (Array.isArray(list) && list.length > 0) {
        setSites(list);
        setSelectedDomain((prev) => prev || list[0].domain);
      }
    } catch {
      // Fallback
    }
  }, []);

  const loadFtp = React.useCallback(async (domain: string) => {
    if (!domain) return;
    try {
      const list = await defaultApiClient.listFtpAccounts(domain);
      setFtpAccounts(Array.isArray(list) ? list : []);
    } catch {
      setFtpAccounts([]);
    }
  }, []);

  React.useEffect(() => {
    loadSites();
  }, [loadSites]);

  React.useEffect(() => {
    if (selectedDomain) {
      loadFtp(selectedDomain);
    }
  }, [selectedDomain, loadFtp]);

  const handleCreateFtp = async () => {
    setErrorMsg(null);
    if (!selectedDomain || !ftpUser.trim() || !ftpPassword) {
      setErrorMsg('Completa el usuario y la contraseña FTP.');
      return;
    }
    try {
      await defaultApiClient.createFtpAccount(selectedDomain, {
        ftpUser: ftpUser.trim(),
        password: ftpPassword,
        path: ftpPath.trim() || '/public_html',
      });
      setFeedback(`Cuenta FTP '${ftpUser.trim()}' creada para ${selectedDomain}.`);
      setOpenModal(false);
      setFtpUser('');
      setFtpPassword('');
      await loadFtp(selectedDomain);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al crear cuenta FTP.');
    }
  };

  const handleDeleteFtp = async (username: string) => {
    const shortName = username.includes('_') ? username.split('_').slice(1).join('_') : username;
    try {
      await defaultApiClient.deleteFtpAccount(selectedDomain, shortName);
      setFeedback(`Cuenta FTP '${username}' eliminada.`);
      await loadFtp(selectedDomain);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al eliminar cuenta FTP.');
    }
  };

  return (
    <Box sx={{ maxWidth: 1100, mx: 'auto' }}>
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, color: '#2D1B17', mb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <FolderSharedRoundedIcon sx={{ color: '#FF6B00', fontSize: '2rem' }} /> Cuentas FTP
          </Typography>
          <Typography variant="body1" sx={{ color: '#667085' }}>
            Accesos FTP / FTPS acotados por directorio para tus sitios de Hosting PHP.
          </Typography>
        </Box>
        <Button
          variant="contained"
          color="primary"
          startIcon={<AddRoundedIcon />}
          disabled={!selectedDomain}
          onClick={() => setOpenModal(true)}
          sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}
        >
          Nueva Cuenta FTP
        </Button>
      </Box>

      {feedback && <Alert severity="success" sx={{ mb: 3 }} onClose={() => setFeedback(null)}>{feedback}</Alert>}
      {errorMsg && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setErrorMsg(null)}>{errorMsg}</Alert>}

      <Paper sx={{ p: 2.5, mb: 3, backgroundColor: '#FFFFFF', borderRadius: 3, border: '1px solid #F2E8DC', display: 'flex', alignItems: 'center', gap: 2 }}>
        <TextField
          select
          size="small"
          label="Sitio Web (Dominio)"
          value={selectedDomain}
          onChange={(e) => setSelectedDomain(e.target.value)}
          sx={{ minWidth: 280 }}
        >
          {sites.map((s) => (
            <MenuItem key={s.domain} value={s.domain}>{s.domain}</MenuItem>
          ))}
        </TextField>
        {selectedDomain && (
          <Typography variant="body2" sx={{ color: '#667085' }}>
            Servidor FTPS: <code>ftp.{selectedDomain}</code> &bull; Puerto: <code>21</code>
          </Typography>
        )}
      </Paper>

      <Paper sx={{ backgroundColor: '#FFFFFF', borderRadius: 3, border: '1px solid #F2E8DC', overflow: 'hidden' }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ backgroundColor: '#FAF6F0' }}>
              <TableRow sx={{ '& th': { color: '#667085', fontWeight: 700, fontSize: '0.8rem' } }}>
                <TableCell>Usuario FTP</TableCell>
                <TableCell>Host</TableCell>
                <TableCell>Directorio Raíz</TableCell>
                <TableCell align="right">Acciones</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {ftpAccounts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} align="center" sx={{ py: 4, color: '#667085' }}>
                    No hay cuentas FTP adicionales creadas para este dominio.
                  </TableCell>
                </TableRow>
              ) : (
                ftpAccounts.map((acc) => (
                  <TableRow key={acc.username}>
                    <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace' }}>{acc.username}</TableCell>
                    <TableCell sx={{ fontFamily: 'monospace' }}>{acc.host}:{acc.port}</TableCell>
                    <TableCell><Chip label={acc.path} size="small" sx={{ fontFamily: 'monospace' }} /></TableCell>
                    <TableCell align="right">
                      <IconButton size="small" color="error" onClick={() => handleDeleteFtp(acc.username)}>
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={openModal} onClose={() => setOpenModal(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Nueva Cuenta FTP</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <TextField label="Usuario FTP" placeholder="deploy" value={ftpUser} onChange={(e) => setFtpUser(e.target.value)} size="small" fullWidth />
          <TextField label="Contraseña" type="password" value={ftpPassword} onChange={(e) => setFtpPassword(e.target.value)} size="small" fullWidth />
          <TextField label="Directorio Permitido" value={ftpPath} onChange={(e) => setFtpPath(e.target.value)} size="small" fullWidth />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOpenModal(false)} sx={{ textTransform: 'none', color: '#667085' }}>Cancelar</Button>
          <Button onClick={handleCreateFtp} variant="contained" color="primary" sx={{ textTransform: 'none', fontWeight: 700 }}>Crear Cuenta</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
