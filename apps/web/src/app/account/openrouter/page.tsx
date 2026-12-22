'use client';

import * as React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import KeyRoundedIcon from '@mui/icons-material/KeyRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import { defaultApiClient } from '../../../modules/api-client';

const OPENROUTER_MODELS = [
  { id: 'google/gemini-2.0-flash-001', label: 'Google Gemini 2.0 Flash (Rápido y económico)' },
  { id: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o Mini' },
  { id: 'anthropic/claude-3.5-sonnet', label: 'Anthropic Claude 3.5 Sonnet' },
  { id: 'deepseek/deepseek-chat', label: 'DeepSeek V3 Chat' },
];

export default function OpenRouterSettingsPage() {
  const [configured, setConfigured] = React.useState(false);
  const [maskedKey, setMaskedKey] = React.useState<string | null>(null);
  const [apiKey, setApiKey] = React.useState('');
  const [model, setModel] = React.useState('google/gemini-2.0-flash-001');
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const loadSettings = React.useCallback(async () => {
    try {
      const data = await defaultApiClient.getOpenRouterSettings();
      setConfigured(Boolean(data?.configured));
      setMaskedKey(data?.maskedKey || null);
      if (data?.model) setModel(data.model);
    } catch {
      // ignore initial load error
    }
  }, []);

  React.useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!apiKey.trim()) {
      setErrorMsg('Ingresa tu API Key de OpenRouter (sk-or-v1-...).');
      return;
    }
    setSaving(true);
    try {
      const res = await defaultApiClient.saveOpenRouterSettings({
        apiKey: apiKey.trim(),
        model,
      });
      setConfigured(true);
      setMaskedKey(res.maskedKey);
      setApiKey('');
      setFeedback('API Key de OpenRouter guardada. Ahora el analizador de repositorios usará IA.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await defaultApiClient.deleteOpenRouterSettings();
      setConfigured(false);
      setMaskedKey(null);
      setFeedback('API Key de OpenRouter eliminada.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo eliminar la clave.');
    }
  };

  return (
    <Box sx={{ maxWidth: 760, mx: 'auto' }}>
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" sx={{ fontWeight: 800, color: '#2D1B17', mb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <AutoAwesomeRoundedIcon sx={{ color: '#FF6B00', fontSize: '2rem' }} /> OpenRouter IA
        </Typography>
        <Typography variant="body1" sx={{ color: '#667085' }}>
          Configura tu API Key de OpenRouter para potenciar el análisis inteligente de repositorios Git y recomendaciones de infraestructura.
        </Typography>
      </Box>

      {feedback && <Alert severity="success" sx={{ mb: 3 }} onClose={() => setFeedback(null)}>{feedback}</Alert>}
      {errorMsg && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setErrorMsg(null)}>{errorMsg}</Alert>}

      <Paper sx={{ p: 3.5, backgroundColor: '#FFFFFF', borderRadius: 3, border: '1px solid #F2E8DC', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h6" sx={{ fontWeight: 800, color: '#2D1B17', display: 'flex', alignItems: 'center', gap: 1 }}>
            <KeyRoundedIcon sx={{ color: '#FF6B00' }} /> Credenciales de OpenRouter
          </Typography>
          <Chip
            label={configured ? `Activa (${maskedKey})` : 'No configurada'}
            color={configured ? 'success' : 'default'}
            size="small"
            sx={{ fontWeight: 700 }}
          />
        </Box>

        <Box component="form" onSubmit={handleSave} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          <TextField
            label="OpenRouter API Key"
            type="password"
            placeholder="sk-or-v1-..."
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            fullWidth
            size="small"
            helperText="Tu clave se almacena de forma segura en el servidor y nunca se expone en el navegador."
          />

          <TextField
            select
            label="Modelo de IA Preferido"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            fullWidth
            size="small"
          >
            {OPENROUTER_MODELS.map((m) => (
              <MenuItem key={m.id} value={m.id}>
                {m.label}
              </MenuItem>
            ))}
          </TextField>

          <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'flex-end', mt: 1 }}>
            {configured && (
              <Button
                variant="outlined"
                color="error"
                startIcon={<DeleteOutlineRoundedIcon />}
                onClick={handleDelete}
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                Eliminar Clave
              </Button>
            )}
            <Button
              type="submit"
              variant="contained"
              color="primary"
              disabled={saving}
              sx={{ textTransform: 'none', fontWeight: 700 }}
            >
              {saving ? 'Guardando...' : 'Guardar Configuración'}
            </Button>
          </Box>
        </Box>
      </Paper>
    </Box>
  );
}
