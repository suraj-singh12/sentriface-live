import { useEffect, useState } from 'react';
import { ActionIcon, Alert, Button, Group, Modal, Select, Switch, Table, TextInput } from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { live } from '../live.js';

const ERRORS = {
  camera_name: 'Give every camera a name of up to 48 characters.',
  camera_url: 'Enter a valid rtsp:// address.',
  camera_url_scheme: 'Only rtsp:// addresses are supported.',
  camera_url_credentials: 'Do not put a user name or password in the address.',
  camera_url_destination: 'This prototype connects only to cameras on this computer (127.0.0.1).',
  camera_id: 'Camera identifiers must be unique.',
  cameras: 'Up to eight cameras can be configured.',
  administrator_required: 'Only an administrator can change cameras.',
};

export function ManageCameras({ opened, onClose, state, apply }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (opened) {
      setRows(state.cameras.map((c) => ({ ...c, url: state.cameraUrls[c.id] || '' })));
      setError(null);
    }
  }, [opened, state.cameras, state.cameraUrls]);

  const update = (i, patch) => setRows((r) => r.map((row, n) => (n === i ? { ...row, ...patch } : row)));
  const add = () => {
    const used = new Set(rows.map((r) => r.id));
    let n = 1;
    while (used.has(`cam${n}`)) n += 1;
    setRows((r) => [...r, { id: `cam${n}`, name: `Camera ${n}`, url: 'rtsp://127.0.0.1:8554/', engine: 'retina', enabled: true }]);
  };
  const save = async () => {
    const result = await live.saveCameras(rows.map(({ id, name, url, engine, enabled }) => ({ id, name, url, engine, enabled })));
    if (result?.error) return setError(ERRORS[result.error] || 'The camera list could not be saved.');
    apply(result);
    onClose();
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Manage cameras" size="xl" centered>
      <p className="modal-lede">Administrators choose which cameras SentriFace Live shows. The ingest engine is an engineering option for this prototype.</p>
      {error && <Alert color="red" variant="light" mb="sm">{error}</Alert>}
      <Table verticalSpacing="xs" className="camera-table">
        <Table.Thead><Table.Tr><Table.Th>Name</Table.Th><Table.Th>Stream address</Table.Th><Table.Th>Engine</Table.Th><Table.Th>Shown</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>
          {rows.map((row, i) => (
            <Table.Tr key={row.id}>
              <Table.Td><TextInput size="xs" aria-label={`Name of ${row.id}`} value={row.name} onChange={(e) => update(i, { name: e.currentTarget.value })} /></Table.Td>
              <Table.Td><TextInput size="xs" aria-label={`Address of ${row.name}`} value={row.url} onChange={(e) => update(i, { url: e.currentTarget.value })} /></Table.Td>
              <Table.Td><Select size="xs" w={110} aria-label={`Engine for ${row.name}`} data={[{ value: 'retina', label: 'Retina' }, { value: 'ffmpeg', label: 'FFmpeg' }]} value={row.engine} onChange={(v) => v && update(i, { engine: v })} allowDeselect={false} /></Table.Td>
              <Table.Td><Switch aria-label={`Show ${row.name}`} checked={row.enabled} onChange={(e) => update(i, { enabled: e.currentTarget.checked })} /></Table.Td>
              <Table.Td><ActionIcon variant="subtle" color="gray" aria-label={`Remove ${row.name}`} onClick={() => setRows((r) => r.filter((_, n) => n !== i))}><IconTrash size={16} /></ActionIcon></Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Group justify="space-between" mt="md">
        <Button variant="subtle" leftSection={<IconPlus size={15} />} onClick={add} disabled={rows.length >= 8}>Add camera</Button>
        <Group gap="xs"><Button variant="default" onClick={onClose}>Cancel</Button><Button onClick={save}>Save cameras</Button></Group>
      </Group>
    </Modal>
  );
}
