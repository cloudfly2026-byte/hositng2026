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
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import Link from 'next/link';
import { ModuleStateContainer } from '../../components/ModuleStateContainer';
import { defaultApiClient } from '../../modules/api-client';

export default function HostingWebPage() {
  const [sites, setSites] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Create Site Modal
  const [openCreateModal, setOpenCreateModal] = React.useState(false);
  const [newDomain, setNewDomain] = React.useState('');
  const [newPhp, setNewPhp] = React.useState('8.3');

  // Domain Options Modal
  const [optionsDomain, setOptionsDomain] = React.useState<string | null>(null);
  const [aliasInput, setAliasInput] = React.useState('');
  const [docrootInput, setDocrootInput] = React.useState('/public_html');
  const [forceSsl, setForceSsl] = React.useState(true);

  const loadSites = React.useCallback(async () => {
    setLoading(true);
    try {
      const list = await defaultApiClient.listHostingSites();
      setSites(Array.isArray(list) ? list : []);
    } catch {
      setSites([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadSites();
  }, [loadSites]);

  const handleCreateSite = async () => {
    setErrorMsg(null);
    if (!newDomain.trim()) {
      setErrorMsg('El nombre de dominio es obligatorio.');
      return;
    }
    try {
      await defaultApiClient.createHostingSite({
        domain: newDomain.trim().toLowerCase(),
        type: 'Hosting PHP',
        phpVersion: newPhp,
      });
      setFeedback(`Sitio '${newDomain.trim()}' creado en Hosting PHP.`);
      setOpenCreateModal(false);
      setNewDomain('');
      await loadSites();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al crear el sitio web.');
    }
  };

  const handleSaveOptions = async () => {
    if (!optionsDomain) return;
    setErrorMsg(null);
    try {
      if (aliasInput.trim()) {
        await defaultApiClient.addWebDomainAlias(optionsDomain, aliasInput.trim());
      }
      if (docrootInput.trim()) {
        await defaultApiClient.updateWebDomainDocroot(optionsDomain, docrootInput.trim());
      }
      await defaultApiClient.setWebDomainForceSsl(optionsDomain, forceSsl);
      setFeedback(`Opciones de dominio actualizadas para ${optionsDomain}.`);
      setOptionsDomain(null);
      setAliasInput('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar opciones de dominio.');
    }
  };

  const state = loading ? 'loading' : sites.length === 0 ? 'empty' : 'success';

  return (
    <Box>
      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, color: '#2D1B17', mb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <LanguageRoundedIcon sx={{ color: '#FF6B00', fontSize: '2rem' }} /> Hosting PHP
          </Typography>
          <Typography variant="body1" sx={{ color: '#667085' }}>
            Administración de sitios web PHP, opciones de dominio web, WordPress y entornos administrados.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddRoundedIcon />}
          onClick={() => setOpenCreateModal(true)}
          sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, backgroundColor: '#FF6B00', '&:hover': { backgroundColor: '#E85A00' } }}
        >
          Crear Nuevo Sitio PHP
        </Button>
      </Box>

      {feedback && <Alert severity="success" sx={{ mb: 3 }} onClose={() => setFeedback(null)}>{feedback}</Alert>}
      {errorMsg && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setErrorMsg(null)}>{errorMsg}</Alert>}

      {/* Content */}
      <ModuleStateContainer state={state} emptyTitle="No hay sitios web configurados" emptyMessage="Crea tu primer sitio web PHP o WordPress para comenzar.">
        <Grid container spacing={3}>
          {sites.map((site) => (
            <Grid item xs={12} key={site.domain}>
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
                      {site.domain}
                    </Typography>
                    <Chip label={site.status || 'HEALTHY'} size="small" sx={{ fontWeight: 700, fontSize: '0.75rem', backgroundColor: '#D1FAE5', color: '#065F46' }} />
                    <Chip label={site.type || 'Hosting PHP'} size="small" sx={{ backgroundColor: '#FFF4E5', color: '#FF6B00', fontWeight: 600, fontSize: '0.75rem' }} />
                  </Box>
                  <Typography variant="body2" sx={{ color: '#667085' }}>
                    Entorno: <strong>PHP {site.phpVersion || '8.3'}</strong> | SSL: <span style={{ color: '#10B981' }}>{site.sslStatus === 'ACTIVE' ? "Let's Encrypt Activo" : 'Pendiente DNS'}</span> | Disco: {site.diskUsedMb || 0} MB
                  </Typography>
                </Box>

                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                  <Button
                    variant="outlined"
                    startIcon={<TuneRoundedIcon />}
                    onClick={() => setOptionsDomain(site.domain)}
                    sx={{ borderColor: '#F2E8DC', color: '#2D1B17', textTransform: 'none', borderRadius: 2, '&:hover': { borderColor: '#FF6B00', backgroundColor: '#FFF8ED' } }}
                  >
                    Opciones de Dominio
                  </Button>
                  <Button
                    component={Link}
                    href="/services/wordpress"
                    variant="contained"
                    startIcon={<SettingsRoundedIcon />}
                    sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2, backgroundColor: '#FF6B00', '&:hover': { backgroundColor: '#E85A00' } }}
                  >
                    Site Tools
                  </Button>
                </Box>
              </Paper>
            </Grid>
          ))}
        </Grid>
      </ModuleStateContainer>

      {/* Modal: Nuevo Sitio PHP */}
      <Dialog open={openCreateModal} onClose={() => setOpenCreateModal(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Nuevo Sitio Web PHP</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <TextField label="Dominio" placeholder="miempresa.com" value={newDomain} onChange={(e) => setNewDomain(e.target.value)} size="small" fullWidth />
          <TextField select label="Versión de PHP" value={newPhp} onChange={(e) => setNewPhp(e.target.value)} size="small" fullWidth>
            <MenuItem value="8.3">PHP 8.3 (Recomendado)</MenuItem>
            <MenuItem value="8.2">PHP 8.2</MenuItem>
            <MenuItem value="8.1">PHP 8.1</MenuItem>
            <MenuItem value="8.0">PHP 8.0</MenuItem>
            <MenuItem value="7.4">PHP 7.4</MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOpenCreateModal(false)} sx={{ textTransform: 'none', color: '#667085' }}>Cancelar</Button>
          <Button onClick={handleCreateSite} variant="contained" color="primary" sx={{ textTransform: 'none', fontWeight: 700 }}>Crear Sitio</Button>
        </DialogActions>
      </Dialog>

      {/* Modal: Opciones de Dominio Web */}
      <Dialog open={Boolean(optionsDomain)} onClose={() => setOptionsDomain(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Opciones de Dominio Web: {optionsDomain}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <TextField label="Agregar Alias de Dominio (opcional)" placeholder={`www.${optionsDomain || 'dominio.com'}`} value={aliasInput} onChange={(e) => setAliasInput(e.target.value)} size="small" fullWidth />
          <TextField label="Document Root Personalizado" placeholder="/public_html o /public" value={docrootInput} onChange={(e) => setDocrootInput(e.target.value)} size="small" fullWidth />
          <FormControlLabel
            control={<Switch checked={forceSsl} onChange={(e) => setForceSsl(e.target.checked)} />}
            label="Forzar redirección automática HTTP → HTTPS"
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOptionsDomain(null)} sx={{ textTransform: 'none', color: '#667085' }}>Cancelar</Button>
          <Button onClick={handleSaveOptions} variant="contained" color="primary" sx={{ textTransform: 'none', fontWeight: 700 }}>Guardar Opciones</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
