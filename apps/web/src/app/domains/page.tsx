'use client';

import * as React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Grid from '@mui/material/Grid';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import LinearProgress from '@mui/material/LinearProgress';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import IconButton from '@mui/material/IconButton';
import DnsRoundedIcon from '@mui/icons-material/DnsRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import SubdirectoryArrowRightRoundedIcon from '@mui/icons-material/SubdirectoryArrowRightRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import Link from 'next/link';
import { defaultApiClient } from '../../modules/api-client';

type TargetType = 'PHP_HOSTING' | 'VIRTUAL_CONTAINER';

interface UiBinding {
  id: string;
  hostname: string;
  subdomainPrefix?: string;
  targetType: TargetType;
  targetIp: string;
  targetServiceId?: string;
  sslStatus: string;
}

interface UiManagedDomain {
  id: string;
  domain: string;
  dnsMode: 'VELUPI_NS' | 'EXTERNAL';
  mailEnabled: boolean;
  bindings: UiBinding[];
}

export default function DomainsPage() {
  const [domains, setDomains] = React.useState<UiManagedDomain[]>([]);
  const [usedQuota, setUsedQuota] = React.useState<number>(0);
  const [maxQuota, setMaxQuota] = React.useState<number>(1);
  const [allowedTargets, setAllowedTargets] = React.useState<TargetType[]>(['PHP_HOSTING']);
  const [nameservers, setNameservers] = React.useState<string[]>(['ns1.velupi.com', 'ns2.velupi.com']);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Add Root Domain Modal
  const [openRootModal, setOpenRootModal] = React.useState(false);
  const [rootDomainInput, setRootDomainInput] = React.useState('');
  const [rootTarget, setRootTarget] = React.useState<TargetType>('PHP_HOSTING');

  // Add Subdomain Modal
  const [openSubModal, setOpenSubModal] = React.useState(false);
  const [selectedRootForSub, setSelectedRootForSub] = React.useState('');
  const [subPrefix, setSubPrefix] = React.useState('');
  const [subTarget, setSubTarget] = React.useState<TargetType>('VIRTUAL_CONTAINER');

  const loadOverview = React.useCallback(async () => {
    try {
      const data = await defaultApiClient.getDomainsOverview();
      setDomains(data.domains || []);
      setUsedQuota(data.quota?.usedRootDomains ?? 0);
      setMaxQuota(data.quota?.maxDomains ?? 1);
      if (Array.isArray(data.allowedTargets) && data.allowedTargets.length > 0) {
        setAllowedTargets(data.allowedTargets);
        setRootTarget(data.allowedTargets[0]);
        setSubTarget(
          data.allowedTargets.includes('VIRTUAL_CONTAINER')
            ? 'VIRTUAL_CONTAINER'
            : data.allowedTargets[0]
        );
      }
      if (Array.isArray(data.nameservers)) {
        setNameservers(data.nameservers);
      }
    } catch {
      // Fallback empty state if unauthenticated in preview
    }
  }, []);

  React.useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleRegisterRoot = async () => {
    setErrorMsg(null);
    if (!rootDomainInput.trim()) {
      setErrorMsg('Ingresa un nombre de dominio válido (ej. miempresa.com).');
      return;
    }
    try {
      await defaultApiClient.registerRootDomain({
        domain: rootDomainInput.trim().toLowerCase(),
        targetType: rootTarget,
      });
      setFeedback(`Dominio '${rootDomainInput.trim()}' registrado y configurado en DNS.`);
      setOpenRootModal(false);
      setRootDomainInput('');
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo registrar el dominio.');
    }
  };

  const handleCreateSubdomain = async () => {
    setErrorMsg(null);
    if (!selectedRootForSub || !subPrefix.trim()) {
      setErrorMsg('Selecciona un dominio raíz e ingresa el prefijo del subdominio (ej. api).');
      return;
    }
    try {
      await defaultApiClient.createSubdomain(selectedRootForSub, {
        subdomainPrefix: subPrefix.trim().toLowerCase(),
        targetType: subTarget,
      });
      setFeedback(
        `Subdominio '${subPrefix.trim().toLowerCase()}.${selectedRootForSub}' creado y enrutado.`
      );
      setOpenSubModal(false);
      setSubPrefix('');
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo crear el subdominio.');
    }
  };

  const handleRetargetRoot = async (domain: string, currentTarget: TargetType) => {
    const nextTarget: TargetType =
      currentTarget === 'PHP_HOSTING' ? 'VIRTUAL_CONTAINER' : 'PHP_HOSTING';
    if (!allowedTargets.includes(nextTarget)) {
      setErrorMsg(
        `Tu plan actual no incluye destino hacia ${
          nextTarget === 'VIRTUAL_CONTAINER' ? 'Contenedores Virtuales' : 'Hosting PHP'
        }.`
      );
      return;
    }
    try {
      await defaultApiClient.retargetRootDomain(domain, { newTargetType: nextTarget });
      setFeedback(`Destino principal de '${domain}' actualizado exitosamente.`);
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo cambiar el destino del dominio.');
    }
  };

  const handleDeleteSubdomain = async (rootDomain: string, bindingId: string) => {
    try {
      await defaultApiClient.deleteSubdomainBinding(rootDomain, bindingId);
      setFeedback('Subdominio eliminado correctamente.');
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo eliminar el subdominio.');
    }
  };

  const quotaPct = maxQuota > 0 ? Math.min(100, Math.round((usedQuota / maxQuota) * 100)) : 0;

  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, color: '#2D1B17', mb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <DnsRoundedIcon sx={{ color: '#FF6B00', fontSize: '2rem' }} /> Dominios
          </Typography>
          <Typography variant="body1" sx={{ color: '#667085' }}>
            Gestión compartida de dominios raíz, subdominios y enrutamiento hacia Hosting PHP o Contenedores Virtuales.
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
          <Button
            component={Link}
            href="/dns"
            variant="outlined"
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, borderColor: '#F2E8DC', color: '#2D1B17', backgroundColor: '#FFFFFF' }}
          >
            Registros DNS Avanzados
          </Button>
          {domains.length > 0 && (
            <Button
              variant="outlined"
              color="primary"
              startIcon={<SubdirectoryArrowRightRoundedIcon />}
              onClick={() => {
                setSelectedRootForSub(domains[0].domain);
                setOpenSubModal(true);
              }}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}
            >
              Crear Subdominio
            </Button>
          )}
          <Button
            variant="contained"
            color="primary"
            startIcon={<AddRoundedIcon />}
            disabled={usedQuota >= maxQuota && maxQuota > 0}
            onClick={() => setOpenRootModal(true)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}
          >
            Agregar Dominio Raíz
          </Button>
        </Box>
      </Box>

      {feedback && (
        <Alert severity="success" sx={{ mb: 3, borderRadius: 2 }} onClose={() => setFeedback(null)}>
          {feedback}
        </Alert>
      )}
      {errorMsg && (
        <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }} onClose={() => setErrorMsg(null)}>
          {errorMsg}
        </Alert>
      )}

      {/* Quota & Nameservers Summary */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 3, backgroundColor: '#FFFFFF', borderRadius: 3, border: '1px solid #F2E8DC', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#2D1B17' }}>
                Cupo de Dominios Raíz según tu Plan
              </Typography>
              <Chip
                label={`${usedQuota} de ${maxQuota} usados`}
                size="small"
                color={usedQuota >= maxQuota ? 'warning' : 'primary'}
                sx={{ fontWeight: 700 }}
              />
            </Box>
            <LinearProgress variant="determinate" value={quotaPct} sx={{ my: 1.5, height: 8, borderRadius: 4 }} />
            <Typography variant="caption" sx={{ color: '#667085' }}>
              Los subdominios creados a partir de tus dominios raíz no consumen cupos adicionales de dominio.
            </Typography>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 3, backgroundColor: '#FFFFFF', borderRadius: 3, border: '1px solid #F2E8DC', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#2D1B17', mb: 1 }}>
              Servidores DNS Autoritativos de Velupi
            </Typography>
            <Typography variant="body2" sx={{ color: '#667085', mb: 1 }}>
              Delega tus dominios a <code>{nameservers[0]}</code> y <code>{nameservers[1]}</code> para enrutamiento y certificados SSL automáticos en todos tus servicios.
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {allowedTargets.includes('PHP_HOSTING') && (
                <Chip label="Destino habilitado: Hosting PHP" size="small" sx={{ backgroundColor: '#FFF4E5', color: '#FF6B00', fontWeight: 700 }} />
              )}
              {allowedTargets.includes('VIRTUAL_CONTAINER') && (
                <Chip label="Destino habilitado: Contenedor Virtual" size="small" sx={{ backgroundColor: '#ECFDF5', color: '#065F46', fontWeight: 700 }} />
              )}
            </Box>
          </Paper>
        </Grid>
      </Grid>

      {/* Domains & Subdomains List */}
      {domains.length === 0 ? (
        <Paper sx={{ p: 5, textAlign: 'center', backgroundColor: '#FFFFFF', borderRadius: 3, border: '1px solid #F2E8DC' }}>
          <Typography variant="h6" sx={{ fontWeight: 700, color: '#2D1B17', mb: 1 }}>
            Aún no tienes dominios registrados en este espacio
          </Typography>
          <Typography variant="body2" sx={{ color: '#667085', mb: 3 }}>
            Agrega tu primer dominio raíz para conectarlo a tu Hosting PHP o a tus Contenedores Virtuales.
          </Typography>
          <Button variant="contained" color="primary" startIcon={<AddRoundedIcon />} onClick={() => setOpenRootModal(true)} sx={{ fontWeight: 700, textTransform: 'none' }}>
            Agregar mi Primer Dominio
          </Button>
        </Paper>
      ) : (
        domains.map((dom) => (
          <Paper key={dom.id} sx={{ mb: 3, backgroundColor: '#FFFFFF', borderRadius: 3, border: '1px solid #F2E8DC', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
            <Box sx={{ p: 2.5, backgroundColor: '#FFFDF9', borderBottom: '1px solid #F2E8DC', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Typography variant="h6" sx={{ fontWeight: 800, color: '#2D1B17' }}>
                  {dom.domain}
                </Typography>
                <Chip label={dom.mailEnabled ? 'Correo Corporativo Activo' : 'Solo Web'} size="small" sx={{ backgroundColor: '#F3F4F6', color: '#374151', fontWeight: 600 }} />
              </Box>
              <Button
                size="small"
                variant="outlined"
                startIcon={<SubdirectoryArrowRightRoundedIcon />}
                onClick={() => {
                  setSelectedRootForSub(dom.domain);
                  setOpenSubModal(true);
                }}
                sx={{ textTransform: 'none', fontWeight: 700 }}
              >
                + Nuevo Subdominio en {dom.domain}
              </Button>
            </Box>

            <TableContainer>
              <Table size="small">
                <TableHead sx={{ backgroundColor: '#FAF6F0' }}>
                  <TableRow sx={{ '& th': { color: '#667085', fontWeight: 700, fontSize: '0.78rem' } }}>
                    <TableCell>Host / Subdominio</TableCell>
                    <TableCell>Nodo de Destino</TableCell>
                    <TableCell>IP de Enrutamiento (Registro A)</TableCell>
                    <TableCell>Estado SSL</TableCell>
                    <TableCell align="right">Acciones</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {dom.bindings.map((b) => (
                    <TableRow key={b.id} sx={{ '& td': { borderColor: '#F2E8DC', py: 1.5 } }}>
                      <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace', color: '#2D1B17' }}>
                        {b.hostname} {!b.subdomainPrefix && <Chip label="Raíz (@)" size="small" sx={{ ml: 1, height: 18, fontSize: '0.65rem' }} />}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={b.targetType === 'VIRTUAL_CONTAINER' ? 'Contenedor Virtual' : 'Hosting PHP'}
                          size="small"
                          sx={{
                            fontWeight: 700,
                            backgroundColor: b.targetType === 'VIRTUAL_CONTAINER' ? '#ECFDF5' : '#FFF4E5',
                            color: b.targetType === 'VIRTUAL_CONTAINER' ? '#065F46' : '#FF6B00',
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', color: '#667085' }}>
                        {b.targetIp}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={b.sslStatus === 'ACTIVE' ? 'SSL Activo' : 'Esperando DNS'}
                          size="small"
                          color={b.sslStatus === 'ACTIVE' ? 'success' : 'warning'}
                          sx={{ fontWeight: 700, fontSize: '0.7rem' }}
                        />
                      </TableCell>
                      <TableCell align="right">
                        {!b.subdomainPrefix && allowedTargets.length > 1 && (
                          <Button
                            size="small"
                            startIcon={<SwapHorizRoundedIcon />}
                            onClick={() => handleRetargetRoot(dom.domain, b.targetType)}
                            sx={{ textTransform: 'none', fontWeight: 600 }}
                          >
                            Cambiar Destino
                          </Button>
                        )}
                        {b.subdomainPrefix && (
                          <IconButton size="small" color="error" onClick={() => handleDeleteSubdomain(dom.domain, b.id)}>
                            <DeleteOutlineRoundedIcon fontSize="small" />
                          </IconButton>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        ))
      )}

      {/* Dialog: Agregar Dominio Raíz */}
      <Dialog open={openRootModal} onClose={() => setOpenRootModal(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, color: '#2D1B17' }}>Agregar Dominio Raíz</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <TextField
            label="Nombre de Dominio"
            placeholder="miempresa.com"
            value={rootDomainInput}
            onChange={(e) => setRootDomainInput(e.target.value)}
            fullWidth
            size="small"
          />
          <TextField
            select
            label="Asignar Dominio Principal a"
            value={rootTarget}
            onChange={(e) => setRootTarget(e.target.value as TargetType)}
            fullWidth
            size="small"
          >
            <MenuItem value="PHP_HOSTING" disabled={!allowedTargets.includes('PHP_HOSTING')}>
              Hosting PHP (Sitios Web PHP, Archivos, FTP y MySQL)
            </MenuItem>
            <MenuItem value="VIRTUAL_CONTAINER" disabled={!allowedTargets.includes('VIRTUAL_CONTAINER')}>
              Contenedor Virtual (Aplicaciones Cloud desde Git)
            </MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOpenRootModal(false)} sx={{ textTransform: 'none', color: '#667085' }}>Cancelar</Button>
          <Button onClick={handleRegisterRoot} variant="contained" color="primary" sx={{ textTransform: 'none', fontWeight: 700 }}>
            Registrar Dominio
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: Crear Subdominio */}
      <Dialog open={openSubModal} onClose={() => setOpenSubModal(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, color: '#2D1B17' }}>Crear Subdominio</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
            <TextField
              label="Prefijo"
              placeholder="api"
              value={subPrefix}
              onChange={(e) => setSubPrefix(e.target.value)}
              size="small"
              sx={{ flex: 1 }}
            />
            <Typography variant="h6" sx={{ fontWeight: 800 }}>.</Typography>
            <TextField
              select
              label="Dominio Raíz"
              value={selectedRootForSub}
              onChange={(e) => setSelectedRootForSub(e.target.value)}
              size="small"
              sx={{ flex: 1.5 }}
            >
              {domains.map((d) => (
                <MenuItem key={d.id} value={d.domain}>
                  {d.domain}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <TextField
            select
            label="Enrutar Subdominio hacia"
            value={subTarget}
            onChange={(e) => setSubTarget(e.target.value as TargetType)}
            fullWidth
            size="small"
          >
            <MenuItem value="VIRTUAL_CONTAINER" disabled={!allowedTargets.includes('VIRTUAL_CONTAINER')}>
              Contenedor Virtual (Apps Node.js, Python, APIs desde Git)
            </MenuItem>
            <MenuItem value="PHP_HOSTING" disabled={!allowedTargets.includes('PHP_HOSTING')}>
              Hosting PHP (Subdominio Web PHP independiente)
            </MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOpenSubModal(false)} sx={{ textTransform: 'none', color: '#667085' }}>Cancelar</Button>
          <Button onClick={handleCreateSubdomain} variant="contained" color="primary" sx={{ textTransform: 'none', fontWeight: 700 }}>
            Crear Subdominio
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
