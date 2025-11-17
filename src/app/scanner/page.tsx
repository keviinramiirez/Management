'use client'

import React, { useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useDispatch, useSelector } from 'react-redux'
import {
  Container,
  Typography,
  Alert,
  Tabs,
  Tab,
  Paper,
} from '@mui/material'
import FolderIcon from '@mui/icons-material/Folder'
import CloudUploadIcon from '@mui/icons-material/CloudUpload'
import ShareIcon from '@mui/icons-material/Share'
import { setSource } from '@/store/slices/scannerSlice'
import type { ScanSource } from '@/types/scanner'
import ScanLocalCard from './ScanLocalCard'
import CollapsibleDirectoryList from './CollapsibleDirectoryList'
import { usePathname } from 'next/navigation';


export default function ScannerPage() {
  const searchParams = useSearchParams()
  const dispatch = useDispatch()
  const pathname = usePathname();
  const { isLoading, error } = useSelector((state: any) => state.scanner)

  const [source, setSourceType] = useState<ScanSource>(
    (searchParams.get('source') as ScanSource) || 'local'
  )
  const [tabValue, setTabValue] = useState(0)

  useEffect(() => {
    dispatch(setSource(source))
    // Set tab based on source
    const sourceMap: Record<ScanSource, number> = { local: 0, drive: 1, sharepoint: 2 }
    setTabValue(sourceMap[source] || 0)
  }, [source, dispatch])

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue)
    const sources: ScanSource[] = ['local', 'drive', 'sharepoint']
    setSourceType(sources[newValue])
    dispatch(setSource(sources[newValue]))
  }


  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 'bold', mb: 4 }}>
        File Scanner
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      <Paper sx={{ mb: 3 }}>
        <Tabs value={tabValue} onChange={handleTabChange} variant="fullWidth">
          <Tab icon={<FolderIcon />} label="Local" />
          <Tab icon={<CloudUploadIcon />} label="Google Drive" />
          <Tab icon={<ShareIcon />} label="SharePoint" />
        </Tabs>
      </Paper>

      <ScanLocalCard tabValue={tabValue} />

      {pathname === '/scanner' && (
        <CollapsibleDirectoryList />
      )}
    </Container>
  )
}

