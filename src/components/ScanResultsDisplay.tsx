'use client'

import { useState } from 'react'
import {
  Box,
  Typography,
  Card,
  CardContent,
  Button,
  Alert,
  CircularProgress,
  Paper,
  Grid,
  Chip,
  IconButton,
  Checkbox,
  FormControlLabel,
  TextField,
  Divider,
} from '@mui/material'
import DownloadIcon from '@mui/icons-material/Download'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import DatabaseIcon from '@mui/icons-material/Storage'
import UploadIcon from '@mui/icons-material/Upload'
import NetworkIcon from '@mui/icons-material/AccountTree'
import {
  storeInNeo4j,
  getNeo4jStats,
  checkNeo4jHealth,
  getDirectoryFromNeo4j,
  uploadFilesBatch,
  getFileRagStatus,
  createSemanticRelationships,
} from '@/services/neo4jApi'
import { useMachineId } from '@/hooks/useMachineId'
import type { FileStructure } from '@/types/neo4j'
import { useDispatch, useSelector } from 'react-redux'
import { setNeo4jDirectoryStructure, setRagStatuses, setSelectedForRag, setUploadStatus, } from '@/store/slices/neoSlice'
import DirectoryNodeStructure from './DirectoryNodeStructure'
import NeoDirectoryStructureCard from './NeoDirectoryStructureCard'

interface ScanResults {
  data: FileStructure
  totalFiles?: number
  totalFolders?: number
  source?: string
  metadata?: Record<string, any>
}

interface ScanResultsDisplayProps {
  scanResults: ScanResults
  showActionButtons?: boolean
  onClearResults?: () => void
  onScanAgain?: () => void
}

export default function ScanResultsDisplay({
  scanResults,
  showActionButtons = false,
  onClearResults,
  onScanAgain,
}: ScanResultsDisplayProps) {
  const { machineId } = useMachineId()
  const { neo4jDirectoryStructure } = useSelector((state: any) => state.neo);
  const [copied, setCopied] = useState(false)
  const [neo4jStatus, setNeo4jStatus] = useState<any>(null)
  const [isStoring, setIsStoring] = useState(false)
  const [storeMessage, setStoreMessage] = useState('')
  const [relationshipSettings, setRelationshipSettings] = useState({
    similarity_threshold: 0.7,
    top_k: 10,
    same_directory_only: false,
    same_document_only: false,
  })
  const [isCreatingRelationships, setIsCreatingRelationships] = useState(false)
  const [relationshipStatus, setRelationshipStatus] = useState<Record<string, string>>({})
  const dispatch = useDispatch();

  const handleCopy = () => {
    const dataStr = JSON.stringify(scanResults.data, null, 2)
    navigator.clipboard.writeText(dataStr).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const handleDownload = () => {
    const dataStr = JSON.stringify(scanResults.data, null, 2)
    const dataBlob = new Blob([dataStr], { type: 'application/json' })
    const url = URL.createObjectURL(dataBlob)
    const link = document.createElement('a')
    link.href = url
    link.download = `scan-results-${new Date().toISOString()}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleStoreInNeo4j = async () => {
    if (!machineId) {
      setStoreMessage('Error: Machine ID not found')
      return
    }

    try {
      setIsStoring(true)
      setStoreMessage('Storing directory in Neo4j…')

      // Check Neo4j health first
      const health = await checkNeo4jHealth()
      if (!health.neo4j_connected) {
        setStoreMessage('❌ Neo4j database is not connected')
        setIsStoring(false)
        return
      }

      // Store the file structure as metadata only (no RAG nodes, no chunks)
      // const result = 
      await storeInNeo4j(
        scanResults.data,
        scanResults.metadata || {},
        {},
        machineId,
        true // metadata only for now
      )

      setStoreMessage('✅ Directory stored in Neo4j (metadata only).');

      // Get updated stats
      const stats = await getNeo4jStats();
      setNeo4jStatus(stats);

      // Refresh Neo4j directory structure after storing
      // Add a small delay to ensure Neo4j transaction is committed
      const rootFullPath = scanResults.data.fullPath || '';
      if (rootFullPath) {
        // Wait a bit to ensure Neo4j has committed the transaction
        await new Promise(resolve => setTimeout(resolve, 500));

        try {
          const neo4jResult = await getDirectoryFromNeo4j(machineId, rootFullPath);
          if (neo4jResult.found && neo4jResult.structure) {
            dispatch(setNeo4jDirectoryStructure(neo4jResult.structure));

            // Fetch RAG statuses for all files
            const fetchRagStatuses = async (node: FileStructure) => {
              if (node.type === 'file') {
                const fileKey = `${machineId}:${node.fullPath || node.id}`;
                try {
                  const status = await getFileRagStatus(machineId, node.fullPath || node.id);
                  dispatch(setRagStatuses({ fileKey: fileKey, status: status.status }))
                } catch (error) {
                  console.error(`Error fetching RAG status for ${node.fullPath}:`, error);
                  dispatch(setRagStatuses({ fileKey: 'none', status: 'none' }))
                }
              }
              if (node.children && Array.isArray(node.children)) {
                for (const child of node.children) {
                  await fetchRagStatuses(child);
                }
              }
            };

            // Clear existing state
            dispatch(setRagStatuses({}));
            dispatch(setSelectedForRag({}));

            // Fetch RAG statuses for all files
            await fetchRagStatuses(neo4jResult.structure);
          }
        } catch (error) {
          console.error('Error refreshing Neo4j structure:', error);
        }
      }
    } catch (error: any) {
      setStoreMessage(`❌ Error storing in Neo4j: ${error.response?.data?.detail || error.message}`);
    } finally {
      setIsStoring(false);
    }
  }

  const handleCreateSemanticRelationships = async (directoryNode: FileStructure) => {
    if (!machineId) {
      setRelationshipStatus(prev => ({ ...prev, [directoryNode.fullPath || directoryNode.id]: 'Error: Machine ID not found' }))
      return
    }

    try {
      setIsCreatingRelationships(true)
      const directoryPath = directoryNode.fullPath || directoryNode.id
      setRelationshipStatus(prev => ({ ...prev, [directoryPath]: 'Creating relationships...' }))

      const res = await createSemanticRelationships(machineId, directoryPath, {
        similarity_threshold: relationshipSettings.similarity_threshold,
        top_k: relationshipSettings.top_k,
        same_directory_only: relationshipSettings.same_directory_only,
        same_document_only: relationshipSettings.same_document_only,
      })

      // Handle response - backend returns {message, result, timestamp}
      const result = res.result || res.summary || res
      const createdRelationships = result.created_relationships || 0
      const processedChunks = result.processed_chunks || 0

      setRelationshipStatus(prev => ({
        ...prev,
        [directoryPath]: `Created ${createdRelationships} relationships from ${processedChunks} chunks`,
      }))
    } catch (e: any) {
      setRelationshipStatus(prev => ({
        ...prev,
        [directoryNode.fullPath || directoryNode.id]: `Error: ${e.response?.data?.detail || e.message}`,
      }))
    } finally {
      setIsCreatingRelationships(false)
    }
  }

  const handleCheckNeo4jConnection = async () => {
    try {
      const health = await checkNeo4jHealth()
      setNeo4jStatus(health)

      if (health.neo4j_connected) {
        const stats = await getNeo4jStats()
        setNeo4jStatus(stats)
      }
    } catch (error) {
      setNeo4jStatus({ status: 'unhealthy', neo4j_connected: false, error: error instanceof Error ? error.message : 'Unknown error' })
    }
  }

  return (
    <Box>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Box>
          <Typography variant="h4" component="h1" sx={{ fontWeight: 'bold', mb: 1 }}>
            Scan Results
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Source: {scanResults.source || 'local'}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant="outlined"
            startIcon={copied ? <CheckCircleIcon /> : <ContentCopyIcon />}
            onClick={handleCopy}
          >
            {copied ? 'Copied!' : 'Copy JSON'}
          </Button>
          <Button
            variant="contained"
            startIcon={<DownloadIcon />}
            onClick={handleDownload}
          >
            Download JSON
          </Button>
        </Box>
      </Box>

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} md={4}>
          <Card sx={{ bgcolor: 'primary.50', background: 'linear-gradient(to bottom right, #e3f2fd, #bbdefb)' }}>
            <CardContent>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Total Files
              </Typography>
              <Typography variant="h3" sx={{ fontWeight: 'bold', color: 'primary.700' }}>
                {scanResults.totalFiles || 0}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card sx={{ bgcolor: 'success.50', background: 'linear-gradient(to bottom right, #e8f5e9, #c8e6c9)' }}>
            <CardContent>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Total Folders
              </Typography>
              <Typography variant="h3" sx={{ fontWeight: 'bold', color: 'success.700' }}>
                {scanResults.totalFolders || 0}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card sx={{ bgcolor: 'info.50', background: 'linear-gradient(to bottom right, #e1f5fe, #b3e5fc)' }}>
            <CardContent>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Source Type
              </Typography>
              <Typography variant="h3" sx={{ fontWeight: 'bold', color: 'info.700', textTransform: 'capitalize' }}>
                {scanResults.source || 'Local'}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Directory Structures - Side by Side */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        {/* Scanned Directory */}
        <Grid item xs={12} md={6}>
          {/* <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}> */}
          <Card sx={{ display: 'flex', flexDirection: 'column' }}>
            <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="subtitle1" whiteSpace="nowrap">Directory Structure (Scanned)</Typography>
                  <Chip label="LOCAL" size="small" sx={{ bgcolor: 'grey.200', color: 'grey.700' }} />
                </Box>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <Button
                    variant="contained"
                    size="small"
                    onClick={handleStoreInNeo4j}
                    disabled={isStoring || !machineId}
                    startIcon={isStoring ? <CircularProgress size={16} /> : <DatabaseIcon />}
                  >
                    {isStoring ? 'Storing...' : 'Store in Neo4j'}
                  </Button>
                  <IconButton onClick={handleCopy} size="small">
                    <ContentCopyIcon />
                  </IconButton>
                  <IconButton onClick={handleDownload} size="small">
                    <DownloadIcon />
                  </IconButton>
                </Box>
              </Box>
              {copied && (
                <Alert severity="success" sx={{ mb: 2 }}>
                  Copied to clipboard!
                </Alert>
              )}
              {storeMessage && (
                <Alert severity={storeMessage.includes('❌') ? 'error' : 'success'} sx={{ mb: 2 }}>
                  {storeMessage}
                </Alert>
              )}
              <Paper variant="outlined" sx={{ p: 2, flex: 1, minHeight: 400, maxHeight: 400, overflow: 'auto', bgcolor: 'grey.50', display: 'flex', flexDirection: 'column' }}>
                <DirectoryNodeStructure node={scanResults.data} />
              </Paper>
            </CardContent>
          </Card>
        </Grid>
        {/* Render selectable Neo4j directory structure with upload button */}
        <Grid item xs={12} md={6}>
          <NeoDirectoryStructureCard scanResults={scanResults} />
        </Grid>
      </Grid>

      {/* Create Semantic Relationships Section */}
      {neo4jDirectoryStructure && (
        <Card sx={{ mt: 3 }}>
          <CardContent>
            <Typography variant="h6" sx={{ mb: 3 }}>
              Create Semantic Relationships
            </Typography>
            <Grid container spacing={3}>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Similarity Threshold (0.0 - 1.0)"
                  type="number"
                  inputProps={{ min: 0, max: 1, step: 0.1 }}
                  value={relationshipSettings.similarity_threshold}
                  onChange={(e) =>
                    setRelationshipSettings(prev => ({
                      ...prev,
                      similarity_threshold: parseFloat(e.target.value) || 0.7,
                    }))
                  }
                  helperText="Only chunks with similarity ≥ this value will be connected"
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Top-K Connections (optional)"
                  type="number"
                  inputProps={{ min: 1 }}
                  value={relationshipSettings.top_k || ''}
                  onChange={(e) =>
                    setRelationshipSettings(prev => ({
                      ...prev,
                      top_k: e.target.value ? parseInt(e.target.value, 10) : prev.top_k,
                    }))
                  }
                  placeholder="No limit"
                  helperText="Maximum relationships per chunk (leave empty for no limit)"
                />
              </Grid>
              <Grid item xs={12}>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={relationshipSettings.same_directory_only}
                        onChange={(e) =>
                          setRelationshipSettings(prev => ({
                            ...prev,
                            same_directory_only: e.target.checked,
                          }))
                        }
                      />
                    }
                    label="Same Directory Only"
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={relationshipSettings.same_document_only}
                        onChange={(e) =>
                          setRelationshipSettings(prev => ({
                            ...prev,
                            same_document_only: e.target.checked,
                          }))
                        }
                      />
                    }
                    label="Same Document Only"
                  />
                </Box>
              </Grid>
              <Grid item xs={12}>
                <Divider sx={{ my: 2 }} />
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Box>
                    <Typography variant="subtitle2" sx={{ mb: 1 }}>
                      Create Relationships for Directory
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Select a directory from the Neo4j structure above and create relationships
                    </Typography>
                  </Box>
                  <Button
                    variant="contained"
                    onClick={() => handleCreateSemanticRelationships(neo4jDirectoryStructure)}
                    disabled={isCreatingRelationships}
                    startIcon={isCreatingRelationships ? <CircularProgress size={20} /> : <NetworkIcon />}
                  >
                    {isCreatingRelationships ? 'Creating...' : 'Create Relationships'}
                  </Button>
                </Box>
                {relationshipStatus[neo4jDirectoryStructure.fullPath || neo4jDirectoryStructure.id] && (
                  <Alert severity="info" sx={{ mt: 2 }}>
                    {relationshipStatus[neo4jDirectoryStructure.fullPath || neo4jDirectoryStructure.id]}
                  </Alert>
                )}
              </Grid>
            </Grid>
          </CardContent>
        </Card>
      )}

      {/* Neo4j Graph Database Section */}
      <Card sx={{ mt: 3 }}>
        <CardContent>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Typography variant="h6">Neo4j Graph Database</Typography>
            <Button
              variant="outlined"
              onClick={handleCheckNeo4jConnection}
              startIcon={<UploadIcon />}
            >
              Check Connection
            </Button>
          </Box>

          {neo4jStatus ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    bgcolor: neo4jStatus.neo4j_connected ? 'success.main' : 'error.main',
                  }}
                />
                <Typography variant="body2" fontWeight="medium">
                  {neo4jStatus.neo4j_connected ? 'Connected' : 'Disconnected'}
                </Typography>
              </Box>

              {neo4jStatus.total_nodes !== undefined && (
                <Grid container spacing={2}>
                  <Grid item xs={4}>
                    <Paper variant="outlined" sx={{ p: 2, textAlign: 'center' }}>
                      <Typography variant="caption" color="text.secondary">
                        Total Nodes
                      </Typography>
                      <Typography variant="h6">{neo4jStatus.total_nodes}</Typography>
                    </Paper>
                  </Grid>
                  <Grid item xs={4}>
                    <Paper variant="outlined" sx={{ p: 2, textAlign: 'center' }}>
                      <Typography variant="caption" color="text.secondary">
                        Files
                      </Typography>
                      <Typography variant="h6">{neo4jStatus.total_files}</Typography>
                    </Paper>
                  </Grid>
                  <Grid item xs={4}>
                    <Paper variant="outlined" sx={{ p: 2, textAlign: 'center' }}>
                      <Typography variant="caption" color="text.secondary">
                        Directories
                      </Typography>
                      <Typography variant="h6">{neo4jStatus.total_directories}</Typography>
                    </Paper>
                  </Grid>
                </Grid>
              )}

              {neo4jStatus.sources && Array.isArray(neo4jStatus.sources) && neo4jStatus.sources.length > 0 && (
                <Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                    Sources:
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {neo4jStatus.sources.map((source: string, index: number) => (
                      <Chip key={index} label={source} size="small" variant="outlined" />
                    ))}
                  </Box>
                </Box>
              )}
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              Click "Check Connection" to see Neo4j status
            </Typography>
          )}
        </CardContent>
      </Card>

      {/* Action Buttons */}
      {showActionButtons && (
        <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, mt: 3 }}>
          {onClearResults && (
            <Button variant="outlined" onClick={onClearResults}>
              Clear Results
            </Button>
          )}
          {onScanAgain && (
            <Button variant="contained" onClick={onScanAgain}>
              Scan Again
            </Button>
          )}
        </Box>
      )}
    </Box>
  )
}

